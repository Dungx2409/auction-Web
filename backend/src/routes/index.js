const express = require('express');
const db = require('../db/knex');

const metaRouter = require('./meta');
const authRouter = require('./auth');
const productsRouter = require('./products');
const ordersRouter = require('./orders');
const accountRouter = require('./account');
const sellerRouter = require('./seller');
const adminRouter = require('./admin');
const usersRouter = require('./users');

const router = express.Router();

router.get('/health', async (req, res) => {
  try {
    await db.healthCheck();
    res.json({
      success: true,
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      success: false,
      status: 'degraded',
      database: 'disconnected',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

router.use('/', metaRouter);
router.use('/auth', authRouter);
router.use('/products', productsRouter);
router.use('/orders', ordersRouter);
router.use('/account', accountRouter);
router.use('/seller', sellerRouter);
router.use('/admin', adminRouter);
router.use('/users', usersRouter);

module.exports = router;
