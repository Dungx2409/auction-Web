const config = require('../config');
const { getKnex } = require('./shared/dbUtils');
const productService = require('./productService');
const orderService = require('./orderService');
const bidService = require('./bidService');
const mailer = require('./mailer');
const { buildFrontendUrl, formatCurrency } = require('../utils/format');

let schedulerTimer = null;
let isTickRunning = false;

async function finalizeProductAuction(productId) {
  if (!productId) {
    return { finalized: false, reason: 'INVALID_PRODUCT_ID' };
  }

  const db = getKnex();
  const transition = await db.transaction(async (trx) => {
    const product = await trx('products').where({ id: productId }).forUpdate().first();
    if (!product) {
      return { transitioned: false, reason: 'NOT_FOUND' };
    }
    if (product.status !== 'active') {
      return { transitioned: false, reason: 'NOT_ACTIVE' };
    }
    if (!product.end_time || new Date(product.end_time).getTime() > Date.now()) {
      return { transitioned: false, reason: 'NOT_EXPIRED' };
    }

    await trx('products')
      .where({ id: productId })
      .update({
        status: 'ended',
        updated_at: trx.fn.now(),
      });

    return { transitioned: true };
  });

  if (!transition.transitioned) {
    return { finalized: false, productId: String(productId), reason: transition.reason };
  }

  const product = await productService.getProductById(productId, { includeBannedSeller: true });
  if (!product) {
    return { finalized: true, productId: String(productId), hasWinner: false, orderId: null };
  }

  const productUrl = buildFrontendUrl(`/products/${product.id}`);
  const finalPriceFormatted = formatCurrency(product.currentPrice ?? product.startPrice);
  const winner = product.highestBidder;

  if (winner?.id) {
    const order = await orderService.ensureOrderForProduct(product);

    if (order?.isNewOrder) {
      if (winner.email) {
        mailer
          .sendAuctionWonEmail({
            to: winner.email,
            toUserId: winner.id,
            winnerName: winner.name,
            productTitle: product.title,
            productUrl,
            finalPrice: finalPriceFormatted,
            sellerName: product.seller?.name,
          })
          .catch((error) => {
            console.warn('[scheduler] Failed to send auction won email:', error.message);
          });
      }

      if (product.seller?.email) {
        mailer
          .sendAuctionEndedForSellerEmail({
            to: product.seller.email,
            toUserId: product.seller.id,
            sellerName: product.seller.name,
            productTitle: product.title,
            productUrl,
            finalPrice: finalPriceFormatted,
            winnerName: winner.name,
            bidCount: Math.max(1, Number(product.bidCount || 0)),
          })
          .catch((error) => {
            console.warn('[scheduler] Failed to send seller auction ended email:', error.message);
          });
      }

      try {
        const autoBids = await bidService.getAutoBidsForProduct(product.id);
        for (const ab of autoBids) {
          if (String(ab.bidderId) === String(winner.id) || !ab.bidderEmail) {
            continue;
          }
          mailer
            .sendAuctionLostEmail({
              to: ab.bidderEmail,
              toUserId: ab.bidderId,
              bidderName: ab.bidderName,
              productTitle: product.title,
              productUrl,
              finalPrice: finalPriceFormatted,
              yourBidAmount: formatCurrency(ab.maxPrice),
            })
            .catch((error) => {
              console.warn('[scheduler] Failed to send auction lost email:', error.message);
            });
        }
      } catch (error) {
        console.warn('[scheduler] Failed to load auto-bids for lost notifications:', error.message);
      }
    }

    return {
      finalized: true,
      productId: product.id,
      hasWinner: true,
      orderId: order?.id ? String(order.id) : null,
    };
  }

  // No bids / no winner: notify seller that auction ended with 0 bids
  if (product.seller?.email) {
    mailer
      .sendAuctionEndedForSellerEmail({
        to: product.seller.email,
        toUserId: product.seller.id,
        sellerName: product.seller.name,
        productTitle: product.title,
        productUrl,
        finalPrice: finalPriceFormatted,
        winnerName: null,
        bidCount: 0,
      })
      .catch((error) => {
        console.warn('[scheduler] Failed to send seller no-bid auction ended email:', error.message);
      });
  }

  return {
    finalized: true,
    productId: product.id,
    hasWinner: false,
    orderId: null,
  };
}

async function finalizeExpiredAuctions() {
  const db = getKnex();
  const now = new Date();
  const expiredRows = await db('products')
    .select('id')
    .where('status', 'active')
    .andWhere('end_time', '<=', now)
    .orderBy('end_time', 'asc')
    .limit(50);

  const results = [];
  let finalizedCount = 0;

  for (const row of expiredRows) {
    try {
      const result = await finalizeProductAuction(row.id);
      if (result.finalized) {
        finalizedCount += 1;
      }
      results.push(result);
    } catch (error) {
      console.error(`[scheduler] Error finalizing auction product #${row.id}:`, error);
      results.push({ finalized: false, productId: String(row.id), error: error.message });
    }
  }

  return {
    checked: expiredRows.length,
    finalizedCount,
    results,
  };
}

async function runScheduledTick() {
  if (isTickRunning) {
    return;
  }
  isTickRunning = true;
  try {
    const summary = await finalizeExpiredAuctions();
    if (summary.finalizedCount > 0) {
      console.info('[scheduler] Finalized %d expired auction(s).', summary.finalizedCount);
    }
  } catch (error) {
    console.error('[scheduler] Tick failed:', error.message);
  } finally {
    isTickRunning = false;
  }
}

function startAuctionScheduler() {
  if (!config.scheduler?.enabled) {
    console.info('[scheduler] Auction scheduler disabled via configuration.');
    return null;
  }

  if (schedulerTimer) {
    return schedulerTimer;
  }

  const intervalMs = config.scheduler.intervalMs || 60000;
  schedulerTimer = setInterval(runScheduledTick, intervalMs);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }

  // Trigger an initial non-blocking check shortly after startup
  const initialTimer = setTimeout(runScheduledTick, 2000);
  if (typeof initialTimer.unref === 'function') {
    initialTimer.unref();
  }

  console.info('[scheduler] Auction scheduler started (interval: %dms).', intervalMs);
  return schedulerTimer;
}

function stopAuctionScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  finalizeProductAuction,
  finalizeExpiredAuctions,
  startAuctionScheduler,
  stopAuctionScheduler,
};
