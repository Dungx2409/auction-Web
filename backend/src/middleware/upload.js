const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const multer = require('multer');
const config = require('../config');

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
]);

function imageFileFilter(req, file, cb) {
  if (file.mimetype && ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype.toLowerCase())) {
    return cb(null, true);
  }
  const error = new Error('Chỉ chấp nhận định dạng ảnh (JPG, PNG, GIF, WEBP).');
  error.code = 'INVALID_FILE_TYPE';
  return cb(error, false);
}

// 1. Product images (stored in temp folder then moved to seller_<id>/product_<id>)
const productStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const tempDir = path.join(config.uploadsDir, 'products', 'temp');
    fs.mkdirSync(tempDir, { recursive: true });
    cb(null, tempDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

const productImagesUpload = multer({
  storage: productStorage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 10,
  },
}).array('productImages', 10);

// 2. Payment invoice images
const invoiceStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const orderId = req.orderContext?.id || req.params.orderId;
    const buyerId = req.orderContext?.buyerId || req.currentUser?.id;
    if (!orderId || !buyerId) {
      return cb(new Error('INVALID_ORDER_CONTEXT'));
    }
    const targetDir = path.join(config.uploadsDir, 'invoices', String(orderId), String(buyerId));
    fsp
      .mkdir(targetDir, { recursive: true })
      .then(() => cb(null, targetDir))
      .catch(cb);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const index = (req.savedInvoiceIndex = (req.savedInvoiceIndex || 0) + 1);
    cb(null, `invoice_${Date.now()}_${index}${ext}`);
  },
});

const invoiceImagesUpload = multer({
  storage: invoiceStorage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 5,
  },
}).array('invoiceImages', 5);

// 3. Shipment proof images
const shipmentProofStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const orderId = req.orderContext?.id || req.params.orderId;
    const sellerId = req.currentUser?.id;
    if (!orderId || !sellerId) {
      return cb(new Error('INVALID_ORDER_CONTEXT'));
    }
    const targetDir = path.join(config.uploadsDir, 'invoices', String(orderId), `seller_${sellerId}`);
    fsp
      .mkdir(targetDir, { recursive: true })
      .then(() => cb(null, targetDir))
      .catch(cb);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const index = (req.savedShipmentProofIndex = (req.savedShipmentProofIndex || 0) + 1);
    cb(null, `shipment_proof_${Date.now()}_${index}${ext}`);
  },
});

const shipmentProofImagesUpload = multer({
  storage: shipmentProofStorage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 5,
  },
}).array('shipmentProofImages', 5);

async function moveFilesToProductFolder(files, sellerId, productId) {
  const productDir = path.join(
    config.uploadsDir,
    'products',
    `seller_${sellerId}`,
    `product_${productId}`
  );
  await fsp.mkdir(productDir, { recursive: true });

  const urls = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    const filename = i === 0 ? `main_${Date.now()}${ext}` : `picture_${i}_${Date.now()}${ext}`;
    const targetPath = path.join(productDir, filename);
    await fsp.rename(file.path, targetPath);
    urls.push(`/uploads/products/seller_${sellerId}/product_${productId}/${filename}`);
  }
  return urls;
}

async function cleanupFiles(files = []) {
  if (!Array.isArray(files) || files.length === 0) return;
  await Promise.allSettled(
    files.map((file) => (file?.path ? fsp.unlink(file.path).catch(() => undefined) : Promise.resolve()))
  );
}

function buildPublicUploadPath(absolutePath) {
  if (!absolutePath) return null;
  const rel = path.relative(config.uploadsDir, absolutePath).replace(/\\/g, '/');
  return `/uploads/${rel}`;
}

module.exports = {
  productImagesUpload,
  invoiceImagesUpload,
  shipmentProofImagesUpload,
  moveFilesToProductFolder,
  cleanupFiles,
  buildPublicUploadPath,
};
