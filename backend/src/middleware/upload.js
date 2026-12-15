const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');

const MIME_TO_EXT = Object.freeze({
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
});

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

function createInvalidFileError(message = 'Chỉ chấp nhận định dạng ảnh hợp lệ (JPG, PNG, GIF, WEBP).') {
  const error = new Error(message);
  error.code = 'INVALID_FILE_TYPE';
  return error;
}

function assertPositiveNumericId(value, label = 'ID') {
  const str = String(value ?? '').trim();
  if (!/^\d+$/.test(str)) {
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }
  return str;
}

function assertPathWithinUploads(targetPath) {
  const resolvedRoot = path.resolve(config.uploadsDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error('INVALID_UPLOAD_PATH');
  }
  return resolvedTarget;
}

function resolveSafeExtFromMime(mimetype) {
  const normalized = String(mimetype || '').toLowerCase();
  return MIME_TO_EXT[normalized] || '.png';
}

function randomToken(bytes = 8) {
  return crypto.randomBytes(bytes).toString('hex');
}

function imageFileFilter(req, file, cb) {
  const mimetype = String(file.mimetype || '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(MIME_TO_EXT, mimetype)) {
    return cb(createInvalidFileError(), false);
  }

  const originalExt = path.extname(file.originalname || '').toLowerCase();
  if (originalExt && !ALLOWED_IMAGE_EXTENSIONS.has(originalExt)) {
    return cb(createInvalidFileError(), false);
  }

  return cb(null, true);
}

async function detectImageMagicExt(filePath) {
  let handle;
  try {
    handle = await fsp.open(filePath, 'r');
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header, 0, 12, 0);
    if (bytesRead < 4) return null;

    // JPEG: FF D8 FF
    if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      return '.jpg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    ) {
      return '.png';
    }
    // GIF: GIF87a / GIF89a
    if (bytesRead >= 6) {
      const ascii6 = header.subarray(0, 6).toString('ascii');
      if (ascii6 === 'GIF87a' || ascii6 === 'GIF89a') {
        return '.gif';
      }
    }
    // WebP: RIFF....WEBP
    if (
      bytesRead >= 12 &&
      header.subarray(0, 4).toString('ascii') === 'RIFF' &&
      header.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return '.webp';
    }

    return null;
  } finally {
    if (handle) {
      await handle.close().catch(() => undefined);
    }
  }
}

async function cleanupFiles(files = []) {
  if (!Array.isArray(files) || files.length === 0) return;
  await Promise.allSettled(
    files.map((file) => (file?.path ? fsp.unlink(file.path).catch(() => undefined) : Promise.resolve()))
  );
}

function withImageMagicValidation(multerMiddleware) {
  return (req, res, next) => {
    multerMiddleware(req, res, async (err) => {
      if (err) {
        return next(err);
      }

      const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];
      if (files.length === 0) {
        return next();
      }

      try {
        for (const file of files) {
          const detectedExt = await detectImageMagicExt(file.path);
          if (!detectedExt) {
            await cleanupFiles(files);
            return next(
              createInvalidFileError(
                'Nội dung tệp tải lên không phải ảnh hợp lệ (JPG, PNG, GIF, WEBP).'
              )
            );
          }
          file.detectedExt = detectedExt;
        }
        return next();
      } catch (validationErr) {
        await cleanupFiles(files);
        return next(validationErr);
      }
    });
  };
}

// 1. Product images (stored in temp folder then moved to seller_<id>/product_<id>)
const productStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const tempDir = assertPathWithinUploads(path.join(config.uploadsDir, 'products', 'temp'));
    fs.mkdirSync(tempDir, { recursive: true });
    cb(null, tempDir);
  },
  filename: (req, file, cb) => {
    const ext = resolveSafeExtFromMime(file.mimetype);
    cb(null, `${Date.now()}-${randomToken(8)}${ext}`);
  },
});

const productImagesUpload = withImageMagicValidation(
  multer({
    storage: productStorage,
    fileFilter: imageFileFilter,
    limits: {
      fileSize: 5 * 1024 * 1024, // 5MB
      files: 10,
    },
  }).array('productImages', 10)
);

// 2. Payment invoice images
const invoiceStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const orderId = assertPositiveNumericId(req.orderContext?.id, 'ORDER_ID');
      const buyerId = assertPositiveNumericId(
        req.orderContext?.buyerId || req.currentUser?.id,
        'BUYER_ID'
      );
      const targetDir = assertPathWithinUploads(
        path.join(config.uploadsDir, 'invoices', orderId, buyerId)
      );
      fsp
        .mkdir(targetDir, { recursive: true })
        .then(() => cb(null, targetDir))
        .catch(cb);
    } catch {
      cb(new Error('INVALID_ORDER_CONTEXT'));
    }
  },
  filename: (req, file, cb) => {
    const ext = resolveSafeExtFromMime(file.mimetype);
    const index = (req.savedInvoiceIndex = (req.savedInvoiceIndex || 0) + 1);
    cb(null, `invoice_${Date.now()}_${index}_${randomToken(4)}${ext}`);
  },
});

const invoiceImagesUpload = withImageMagicValidation(
  multer({
    storage: invoiceStorage,
    fileFilter: imageFileFilter,
    limits: {
      fileSize: 10 * 1024 * 1024,
      files: 5,
    },
  }).array('invoiceImages', 5)
);

// 3. Shipment proof images
const shipmentProofStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const orderId = assertPositiveNumericId(req.orderContext?.id, 'ORDER_ID');
      const sellerId = assertPositiveNumericId(req.currentUser?.id, 'SELLER_ID');
      const targetDir = assertPathWithinUploads(
        path.join(config.uploadsDir, 'invoices', orderId, `seller_${sellerId}`)
      );
      fsp
        .mkdir(targetDir, { recursive: true })
        .then(() => cb(null, targetDir))
        .catch(cb);
    } catch {
      cb(new Error('INVALID_ORDER_CONTEXT'));
    }
  },
  filename: (req, file, cb) => {
    const ext = resolveSafeExtFromMime(file.mimetype);
    const index = (req.savedShipmentProofIndex = (req.savedShipmentProofIndex || 0) + 1);
    cb(null, `shipment_proof_${Date.now()}_${index}_${randomToken(4)}${ext}`);
  },
});

const shipmentProofImagesUpload = withImageMagicValidation(
  multer({
    storage: shipmentProofStorage,
    fileFilter: imageFileFilter,
    limits: {
      fileSize: 10 * 1024 * 1024,
      files: 5,
    },
  }).array('shipmentProofImages', 5)
);

async function moveFilesToProductFolder(files, sellerId, productId) {
  const safeSellerId = assertPositiveNumericId(sellerId, 'SELLER_ID');
  const safeProductId = assertPositiveNumericId(productId, 'PRODUCT_ID');
  const productDir = assertPathWithinUploads(
    path.join(config.uploadsDir, 'products', `seller_${safeSellerId}`, `product_${safeProductId}`)
  );
  await fsp.mkdir(productDir, { recursive: true });

  const urls = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const ext = file.detectedExt || resolveSafeExtFromMime(file.mimetype);
    const filename =
      i === 0
        ? `main_${Date.now()}_${randomToken(4)}${ext}`
        : `picture_${i}_${Date.now()}_${randomToken(4)}${ext}`;
    const targetPath = assertPathWithinUploads(path.join(productDir, filename));
    await fsp.rename(file.path, targetPath);
    urls.push(`/uploads/products/seller_${safeSellerId}/product_${safeProductId}/${filename}`);
  }
  return urls;
}

function buildPublicUploadPath(absolutePath) {
  if (!absolutePath) return null;
  const safePath = assertPathWithinUploads(absolutePath);
  const rel = path.relative(config.uploadsDir, safePath).replace(/\\/g, '/');
  return `/uploads/${rel}`;
}

module.exports = {
  productImagesUpload,
  invoiceImagesUpload,
  shipmentProofImagesUpload,
  moveFilesToProductFolder,
  cleanupFiles,
  buildPublicUploadPath,
  detectImageMagicExt,
};
