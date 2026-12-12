const express = require('express');
const multer = require('multer');
const { protect } = require('./auth');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { getPublicSiteUrl } = require('../site-origin');


const JWT_PAYLOAD = 'your_super_secure_jwt_secret_key_12345ghibs2567rjfhrfhhw';
const uploadsDir = path.join(__dirname, '..', 'uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// GET /api/image/preview/:id — owner-only preview without decrementing views.
router.get('/preview/:id', protect(), async (req, res) => {
  try {
    const [rows] = await req.app.get('pool').query(
      'SELECT image_path, file_name FROM images WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'This image is unavailable.' });
    const targetFilePath = path.join(uploadsDir, path.basename(rows[0].image_path));
    if (!fs.existsSync(targetFilePath)) return res.status(404).json({ error: 'The image file is no longer available.' });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(targetFilePath);
  } catch (error) {
    console.error('Image preview failed:', error);
    return res.status(500).json({ error: 'Could not load this image preview.' });
  }
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },

  filename: (req, file, cb) => {
    const uniqueSuffix =
      Date.now() + '-' + Math.round(Math.random() * 1E9);

    cb(
      null,
      uniqueSuffix + path.extname(file.originalname)
    );
  }
});

const upload = multer({
  storage: storage
});


// 1. UPLOAD ROUTE
// POST /api/image/upload-asset — upload an image asset and charge its token cost.
router.post('/upload-asset', protect(), upload.single('graphicAsset'), async (req, res) => {

  
  const pool = req.app.get('pool');
  const userId = req.user ? req.user.id : null; 
  const TOKEN_COST = 2;

  let allowedViews = parseInt(req.body.allowed_views, 10) || 5; 
  if (allowedViews > 20) {
    if (req.file) fs.unlinkSync(req.file.path); // Clean up uploaded file on failure
    return res.status(400).json({ error: 'Maximum viewing ceiling cannot exceed 20 views.' });
  }
  if (allowedViews < 1) allowedViews = 1;

  const recipientTagname = req.body.recipient_tagname;
  if (!recipientTagname || !recipientTagname.trim()) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Choose an accepted friend before sending a private moment.' });
  }
  let connection;
  let transactionStarted = false;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No graphic asset chunks captured.' });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    // Handle optional recipient resolution
    let recipientId = null;
    if (recipientTagname && recipientTagname.trim() !== "") {
      const cleanTag = recipientTagname.toLowerCase().trim();
      const [recipientRows] = await connection.query('SELECT id FROM users WHERE tagname = ?', [cleanTag]);
      
      if (recipientRows.length === 0) {
        await connection.rollback();
        transactionStarted = false;
        fs.unlinkSync(req.file.path);
        return res.status(444).json({ error: `No active profile found matching tagname @${recipientTagname}` });
      }
      recipientId = recipientRows[0].id;

      if (recipientId === userId) {
        await connection.rollback();
        transactionStarted = false;
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'You cannot target yourself as the restricted recipient.' });
      }

      const [friendRows] = await connection.query(
        `SELECT id FROM friend_requests WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) LIMIT 1`,
        [userId, recipientId, recipientId, userId]
      );
      if (!friendRows.length) {
        await connection.rollback();
        transactionStarted = false;
        fs.unlinkSync(req.file.path);
        return res.status(403).json({ error: 'You can only send private moments to an accepted friend.' });
      }
    }

    // Balance verification
    const [userWalletRows] = await connection.query('SELECT tokens FROM users WHERE id = ? FOR UPDATE', [userId]);
    if (userWalletRows.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: 'User wallet record not found.' });
    }

    const currentBalance = userWalletRows[0].tokens;
    if (currentBalance < TOKEN_COST) {
      await connection.rollback();
      transactionStarted = false;
      fs.unlinkSync(req.file.path);
      return res.status(402).json({ error: `Insufficient funds. Balance: ${currentBalance}` });
    }

    const [equippedSkinRows] = await connection.query(
      'SELECT skin_id FROM user_skins WHERE user_id = ? AND is_equipped = true',
      [userId]
    );
    const activeSkinId = equippedSkinRows.length > 0 ? equippedSkinRows[0].skin_id : null;

    // Deduct Tokens
    await connection.query('UPDATE users SET tokens = tokens - ? WHERE id = ?', [TOKEN_COST, userId]);

    // Save the LOCAL FILE PATH string instead of raw data blob
    const insertQuery = `
      INSERT INTO images (id, image_path, file_name, allowed_views, user_id, recipient_id, skin_id, image_prompt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const imageId = crypto.randomUUID();
    await connection.query(insertQuery, [
      imageId,
      req.file.path, // relative path (e.g., "uploads/172000000-12345.png")
      req.file.originalname, 
      allowedViews, 
      userId, 
      recipientId,
      activeSkinId,
      typeof req.body.image_prompt === 'string' ? req.body.image_prompt.trim().slice(0, 80) : null
    ]);

    await connection.commit();
    transactionStarted = false;

    const shareableUrl = `${getPublicSiteUrl(req)}/image/${encodeURIComponent(imageId)}`;
    return res.json({ success: true, shareableUrl, id: imageId });

  } catch (err) {
    if (connection && transactionStarted) {
      await connection.rollback();
    }
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    console.error(err); 
    return res.status(500).json({ error: 'Data pipeline processing failure.', details: err.message });
  } finally {
    if (connection) connection.release();
  }
});



// GET /api/image/view-asset/:id — retrieve an image asset for its recipient.
router.get('/view-asset/:id', async (req, res) => {
  const pool = req.app.get('pool');
  const imageId = req.params.id;

  const uploadsDir = path.join(__dirname, '..', 'uploads');

  // 1. Authenticate user via Header or Query Parameter
  let currentUserId = null;
  let token = null;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.query.token) {
    token = req.query.token;
  }

  if (token) {
    try {
      const JWT_SECRET = JWT_PAYLOAD;
      const decoded = jwt.verify(token, JWT_SECRET);
      currentUserId = decoded.id || decoded.userId || decoded.sub;
    } catch (e) {
      console.warn("Invalid or expired JWT token provided during asset view.");
    }
  }

  try {
    const [imageRows] = await pool.query(
      `SELECT i.image_path, i.file_name, i.allowed_views, i.recipient_id, i.expired_at, i.image_prompt,
        COALESCE(
          i.skin_id,
          (SELECT us.skin_id FROM user_skins us WHERE us.user_id = i.user_id AND us.is_equipped = true LIMIT 1)
        ) AS skin_id
       FROM images i
       WHERE i.id = ?`,
      [imageId]
    );

    if (imageRows.length === 0) {
      return res.status(404).json({ error: 'Asset missing or already self-destructed.' });
    }

    const imageRecord = imageRows[0];

    // 2. Recipient Restriction Check
    if (imageRecord.recipient_id !== null) {
      if (!currentUserId || String(imageRecord.recipient_id) !== String(currentUserId)) {
        return res.status(403).json({ error: 'Access denied. You are not the authorized reader of this asset.' });
      }
    }

    if (imageRecord.expired_at || imageRecord.allowed_views <= 0) {
      return res.status(410).json({ error: 'This image has reached its view limit.' });
    }

    // 3. Fix Path Duplication: Extract ONLY the filename from the stored DB string
    const cleanFileName = path.basename(imageRecord.image_path);

    // Resolve exact local path on disk
    const targetFilePath = path.join(uploadsDir, cleanFileName);

    // Safeguard check
    if (!fs.existsSync(targetFilePath)) {
      console.error(`File asset missing from disk architecture lookup target: ${targetFilePath}`);
      return res.status(404).json({ error: 'Asset structural data file missing from backend nodes.' });
    }

    // Reserve this view atomically and timestamp the first moment the limit is reached.
    const [viewUpdate] = await pool.query(
      `UPDATE images
         SET expired_at = IF(allowed_views <= 1, COALESCE(expired_at, CURRENT_TIMESTAMP), expired_at),
           allowed_views = allowed_views - 1
       WHERE id = ? AND allowed_views > 0 AND expired_at IS NULL`,
      [imageId]
    );
    if (viewUpdate.affectedRows === 0) {
      return res.status(410).json({ error: 'This image has reached its view limit.' });
    }

    // Expose the prompt metadata to browser clients so the frontend can render it.
    res.setHeader('Access-Control-Expose-Headers', 'X-Skin-Id, X-Image-Prompt, Content-Range, Accept-Ranges, Content-Length');
    if (imageRecord.skin_id) res.setHeader('X-Skin-Id', imageRecord.skin_id);
    if (imageRecord.image_prompt) res.setHeader('X-Image-Prompt', encodeURIComponent(imageRecord.image_prompt));

    // 5. Stream file downstream
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Disposition', `inline; filename="${imageRecord.file_name}"`);
    return res.sendFile(targetFilePath);

  } catch (err) {
    console.error("API View Route Pipeline Failure:", err);
    return res.status(500).json({ error: 'Pipeline structural lookup failure.' });
  }
});

// DELETE /api/image/purge-asset/:id — permanently remove an expired image asset.
router.delete('/purge-asset/:id', async (req, res) => {
  const pool = req.app.get('pool');
  const imageId = req.params.id;

  try {
    await pool.query('DELETE FROM images WHERE id = ?', [imageId]);
    return res.json({ success: true, message: 'Asset wiped from registration arrays.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to execute structural wipe sequence.' });
  }
});

module.exports = router;
