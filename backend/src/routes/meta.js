const express = require('express');
const config = require('../config');
const dataService = require('../services/dataService');
const { serializeProductCard } = require('../utils/serializer');
const { buildWatchSet, applyWatchState } = require('./_helpers');

const router = express.Router();

router.get('/meta', async (req, res) => {
  const [categories, settings] = await Promise.all([
    dataService.getCategories(),
    dataService.getSettings(),
  ]);

  res.json({
    success: true,
    categories,
    settings,
    recaptchaSiteKey: config.recaptchaSiteKey || '',
  });
});

router.get('/home', async (req, res) => {
  const currentUserId = req.currentUser?.id ? String(req.currentUser.id) : null;
  const watchSet = buildWatchSet(req.watchlistProductIds);

  const [endingSoonRaw, mostBidsRaw, highestPriceRaw] = await Promise.all([
    dataService.getProductsEndingSoon(5),
    dataService.getProductsMostBids(5),
    dataService.getProductsHighestPrice(5),
  ]);

  const endingSoon = applyWatchState(endingSoonRaw, watchSet).map((p) =>
    serializeProductCard(p, { currentUserId })
  );
  const mostBids = applyWatchState(mostBidsRaw, watchSet).map((p) =>
    serializeProductCard(p, { currentUserId })
  );
  const highestPrice = applyWatchState(highestPriceRaw, watchSet).map((p) =>
    serializeProductCard(p, { currentUserId })
  );

  res.json({
    success: true,
    endingSoon,
    mostBids,
    highestPrice,
  });
});

module.exports = router;
