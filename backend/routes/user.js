const express = require('express');
const fs = require('fs');
const path = require('path');
const { protect } = require('./auth'); // Secure using your factory function middleware
const router = express.Router();
const bcrypt =require("bcrypt")
const crypto = require('crypto');

// GET /api/user/profile — return the signed-in user's profile and token balance.
router.get('/profile', protect(), async (req, res) => {
  const pool = req.app.get('pool');
  const userId = req.user.id;

  try {
    const result = await pool.query(
      'SELECT id, full_name, email, tagname, tokens, role FROM users WHERE id = ?',
      [userId]
    );
    const [rows] = result;
    if (rows.length === 0) return res.status(404).json({ error: 'User not found.' });
    
    return res.json({ success: true, profile: rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve profile records.' });
  }
});

// GET /api/user/links — list the signed-in user's shared content and view counts.
router.get('/links', protect(), async (req, res) => {
  const pool = req.app.get('pool');
  const userId = req.user.id;

  try {
    const [links] = await pool.query(`
      SELECT * FROM (
        SELECT
          tn.id,
          'note' AS content_type,
          LEFT(tn.note_content, 160) AS label,
          tn.allowed_views AS views_allowed,
          tn.current_views AS views_used,
          GREATEST(tn.allowed_views - tn.current_views, 0) AS views_remaining,
          recipient.tagname AS recipient_tagname,
          tn.created_at,
          (tn.current_views < tn.allowed_views AND tn.expired_at IS NULL) AS is_active
        FROM text_notes tn
        LEFT JOIN users recipient ON recipient.id = tn.recipient_id
        WHERE tn.user_id = ?

        UNION ALL

        SELECT
          i.id,
          'image' AS content_type,
          i.file_name AS label,
          NULL AS views_allowed,
          NULL AS views_used,
          i.allowed_views AS views_remaining,
          recipient.tagname AS recipient_tagname,
          i.created_at,
          (i.allowed_views > 0 AND i.expired_at IS NULL) AS is_active
        FROM images i
        LEFT JOIN users recipient ON recipient.id = i.recipient_id
        WHERE i.user_id = ?

        UNION ALL

        SELECT
          vn.id,
          'voice' AS content_type,
          'Voice note' AS label,
          vn.allowed_plays AS views_allowed,
          vn.current_plays AS views_used,
          GREATEST(vn.allowed_plays - vn.current_plays, 0) AS views_remaining,
          recipient.tagname AS recipient_tagname,
          vn.created_at,
          (vn.current_plays < vn.allowed_plays AND vn.expired_at IS NULL) AS is_active
        FROM voice_notes vn
        LEFT JOIN users recipient ON recipient.id = vn.recipient_id
        WHERE vn.user_id = ?
      ) AS user_links
      ORDER BY created_at DESC
      LIMIT 200
    `, [userId, userId, userId]);

    return res.json({ success: true, links });
  } catch (err) {
    console.error('User link history failed:', err);
    return res.status(500).json({ error: 'Unable to load your shared links.' });
  }
});

// DELETE /api/user/links/:type/:id — owner may remove content after its limit is reached.
router.delete('/links/:type/:id', protect(), async (req, res) => {
  const { type, id } = req.params;
  const userId = req.user.id;
  const pool = req.app.get('pool');
  const expiredCondition = '(expired_at IS NOT NULL OR current_views >= allowed_views)';

  try {
    if (type === 'note') {
      const [result] = await pool.query(
        `DELETE FROM text_notes WHERE id = ? AND user_id = ? AND ${expiredCondition}`,
        [id, userId]
      );
      if (!result.affectedRows) return res.status(404).json({ error: 'Expired note not found.' });
    } else if (type === 'voice') {
      const [result] = await pool.query(
        'DELETE FROM voice_notes WHERE id = ? AND user_id = ? AND (expired_at IS NOT NULL OR current_plays >= allowed_plays)',
        [id, userId]
      );
      if (!result.affectedRows) return res.status(404).json({ error: 'Expired voice note not found.' });
    } else if (type === 'image') {
      const [rows] = await pool.query(
        'SELECT image_path FROM images WHERE id = ? AND user_id = ? AND (expired_at IS NOT NULL OR allowed_views <= 0)',
        [id, userId]
      );
      if (!rows.length) return res.status(404).json({ error: 'Expired image not found.' });
      const [result] = await pool.query(
        'DELETE FROM images WHERE id = ? AND user_id = ? AND (expired_at IS NOT NULL OR allowed_views <= 0)',
        [id, userId]
      );
      if (!result.affectedRows) return res.status(404).json({ error: 'Expired image not found.' });
      const imagePath = path.join(__dirname, '..', 'uploads', path.basename(rows[0].image_path));
      fs.promises.unlink(imagePath).catch((error) => {
        if (error.code !== 'ENOENT') console.error('Expired image delete failed:', error);
      });
    } else {
      return res.status(400).json({ error: 'Unsupported content type.' });
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('Expired content delete failed:', error);
    return res.status(500).json({ error: 'Could not delete this expired link.' });
  }
});

// PUT /api/user/update-tagname — change the signed-in user's public tagname.
router.put('/update-tagname', protect(), async (req, res) => {
  const pool = req.app.get('pool');
  const userId = req.user.id;
  const { new_tagname } = req.body;

  if (!new_tagname || new_tagname.trim() === "") {
    return res.status(400).json({ error: 'New tagname cannot be empty.' });
  }

  const tagnameRegex = /^[a-zA-Z0-9_]+$/;
  if (!tagnameRegex.test(new_tagname)) {
    return res.status(400).json({ error: 'Tagname can only contain letters, numbers, and underscores.' });
  }

  try {
    const updateQuery = `
      UPDATE users 
      SET tagname = ?
      WHERE id = ?
    `;
    await pool.query(updateQuery, [new_tagname.toLowerCase().trim(), userId]);
    const [rows] = await pool.query('SELECT id, tagname FROM users WHERE id = ?', [userId]);
    return res.json({ success: true, message: 'Tagname updated successfully.', tagname: rows[0].tagname });
    
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'This tagname is already taken.' });
    return res.status(500).json({ error: 'Failed to update tagname configuration.' });
  }
});

// GET /api/user/friends — accepted friends plus incoming and outgoing requests.
router.get('/friends', protect(), async (req, res) => {
  const pool = req.app.get('pool');
  const userId = req.user.id;
  try {
    const [friends] = await pool.query(`
      SELECT fr.id, u.id AS user_id, u.full_name, u.tagname
      FROM friend_requests fr
      JOIN users u ON u.id = CASE WHEN fr.requester_id = ? THEN fr.addressee_id ELSE fr.requester_id END
      WHERE (fr.requester_id = ? OR fr.addressee_id = ?) AND fr.status = 'accepted'
      ORDER BY u.tagname ASC
    `, [userId, userId, userId]);
    const [incoming] = await pool.query(`
      SELECT fr.id, u.id AS user_id, u.full_name, u.tagname, fr.created_at
      FROM friend_requests fr JOIN users u ON u.id = fr.requester_id
      WHERE fr.addressee_id = ? AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
    `, [userId]);
    const [outgoing] = await pool.query(`
      SELECT fr.id, u.id AS user_id, u.full_name, u.tagname, fr.created_at
      FROM friend_requests fr JOIN users u ON u.id = fr.addressee_id
      WHERE fr.requester_id = ? AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
    `, [userId]);
    return res.json({ success: true, friends, incoming, outgoing });
  } catch (error) {
    console.error('Friend list failed:', error);
    return res.status(500).json({ error: 'Could not load your friends.' });
  }
});

// GET /api/user/search — find a user by exact or partial tagname.
router.get('/search', protect(), async (req, res) => {
  const query = String(req.query.q || '').trim().replace(/^@/, '').trim().toLowerCase();
  if (query.length < 2) return res.json({ success: true, users: [] });
  try {
    const [users] = await req.app.get('pool').query(
      'SELECT id, full_name, tagname FROM users WHERE id <> ? AND LOCATE(?, LOWER(tagname)) > 0 ORDER BY (LOWER(tagname) = ?) DESC, tagname LIMIT 10',
      [req.user.id, query, query]
    );
    return res.json({ success: true, users });
  } catch (error) {
    console.error('User search failed:', error);
    return res.status(500).json({ error: 'Could not search users.' });
  }
});

// POST /api/user/friend-requests — send a friend request by tagname.
router.post('/friend-requests', protect(), async (req, res) => {
  const pool = req.app.get('pool');
  const requesterId = req.user.id;
  const tagname = String(req.body.tagname || '').trim().replace(/^@/, '').trim().toLowerCase();
  if (!tagname) return res.status(400).json({ error: 'Enter a tagname first.' });
  try {
    const [targets] = await pool.query('SELECT id, full_name, tagname FROM users WHERE LOWER(tagname) = ?', [tagname]);
    if (!targets.length) return res.status(404).json({ error: `No user found with the tagname @${tagname}.` });
    const target = targets[0];
    if (target.id === requesterId) return res.status(400).json({ error: 'You cannot add yourself as a friend.' });
    if (req.body.userId && req.body.userId !== target.id) {
      return res.status(409).json({ error: 'This tag has changed. Search again.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      // Lock both accounts in the same order even for reciprocal requests.
      const [accounts] = await connection.query(
        'SELECT id FROM users WHERE id IN (?, ?) ORDER BY id FOR UPDATE',
        [requesterId, target.id]
      );
      if (accounts.length !== 2) {
        await connection.rollback();
        return res.status(404).json({ error: 'Account no longer available.' });
      }
      const [existing] = await connection.query(
        `SELECT id, status, requester_id FROM friend_requests
         WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
         ORDER BY (status = 'accepted') DESC, (status = 'pending') DESC LIMIT 1 FOR UPDATE`,
        [requesterId, target.id, target.id, requesterId]
      );
      const request = existing[0];
      if (request && request.status !== 'rejected') {
        await connection.rollback();
        if (request.status === 'accepted') return res.status(409).json({ error: 'You are already friends.' });
        return res.status(409).json({ error: request.requester_id === requesterId ? 'Friend request already sent.' : 'This user already sent you a request.' });
      }
      if (request) await connection.query('DELETE FROM friend_requests WHERE id = ?', [request.id]);
      await connection.query('INSERT INTO friend_requests (id, requester_id, addressee_id) VALUES (?, ?, ?)', [crypto.randomUUID(), requesterId, target.id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return res.status(201).json({ success: true, message: `Friend request sent to @${target.tagname}.` });
  } catch (error) {
    console.error('Friend request failed:', error);
    return res.status(500).json({ error: 'Could not send the friend request.' });
  }
});

// PATCH /api/user/friend-requests/:id — accept or reject an incoming request.
router.patch('/friend-requests/:id', protect(), async (req, res) => {
  const action = req.body.action;
  if (!['accept', 'reject'].includes(action)) return res.status(400).json({ error: 'Choose accept or reject.' });
  try {
    const [result] = await req.app.get('pool').query(
      'UPDATE friend_requests SET status = ? WHERE id = ? AND addressee_id = ? AND status = \'pending\'',
      [action === 'accept' ? 'accepted' : 'rejected', req.params.id, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Friend request is no longer available.' });
    return res.json({ success: true, message: action === 'accept' ? 'Friend request accepted.' : 'Friend request rejected.' });
  } catch (error) {
    console.error('Friend request update failed:', error);
    return res.status(500).json({ error: 'Could not update the friend request.' });
  }
});

// DELETE /api/user/friends/:id — remove an accepted friend.
router.delete('/friends/:id', protect(), async (req, res) => {
  try {
    const [result] = await req.app.get('pool').query(
      `DELETE FROM friend_requests WHERE id = ? AND status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`,
      [req.params.id, req.user.id, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Friendship not found.' });
    return res.json({ success: true });
  } catch (error) {
    console.error('Friend removal failed:', error);
    return res.status(500).json({ error: 'Could not remove this friend.' });
  }
});

// POST /api/user/gift-tokens — transfer tokens to another user.
router.post('/gift-tokens', protect(), async (req, res) => {
  const pool = req.app.get('pool');
  const senderId = req.user.id;
  const { recipient_tagname, amount_to_gift, confirm_password } = req.body;
  
  const giftAmount = parseInt(amount_to_gift, 10);

  // 1. Initial Validation
  if (!confirm_password) {
    return res.status(400).json({ error: 'Password confirmation is required to authorize transactions.' });
  }

  if (!recipient_tagname || !giftAmount || giftAmount <= 0) {
    return res.status(400).json({ error: 'Valid recipient tagname and positive token volume required.' });
  }

  let connection;
  try {
    // Start an atomic isolation transaction block
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // 2. Fetch sender details including password_hash for authorization verification
    const [senderRows] = await connection.query(
      'SELECT tokens, tagname, password_hash FROM users WHERE id = ? FOR UPDATE',
      [senderId]
    );
    const sender = senderRows[0];

    // 3. Verify security credentials before mutating state parameters
    const isPasswordMatch = await bcrypt.compare(confirm_password, sender.password_hash);
    if (!isPasswordMatch) {
      await connection.rollback();
      return res.status(401).json({ error: 'Security authorization failed. Incorrect password.' });
    }

    // 4. Validate asset balance checks
    if (sender.tokens < giftAmount) {
      await connection.rollback();
      return res.status(400).json({ error: `Insufficient token balance. You only have ${sender.tokens} tokens.` });
    }

    // 5. Prevent self-gifting loops
    const cleanRecipientTag = recipient_tagname.toLowerCase().trim();
    if (sender.tagname === cleanRecipientTag) {
      await connection.rollback();
      return res.status(400).json({ error: 'You cannot send gift credits to your own tagname configuration.' });
    }

    // 6. Verify and lock the target recipient record row
    const [recipientRows] = await connection.query('SELECT id FROM users WHERE tagname = ? FOR UPDATE', [cleanRecipientTag]);
    if (recipientRows.length === 0) {
      await connection.rollback();
      return res.status(444).json({ error: `No active profile assigned to tagname handle "${recipient_tagname}".` });
    }
    const recipientId = recipientRows[0].id;

    // 7. Atomic balance balance operations execution
    await connection.query('UPDATE users SET tokens = tokens - ? WHERE id = ?', [giftAmount, senderId]);
    await connection.query('UPDATE users SET tokens = tokens + ? WHERE id = ?', [giftAmount, recipientId]);

    // Commit adjustments down permanently
    await connection.commit();
    return res.json({ success: true, message: `Successfully transferred ${giftAmount} tokens directly to @${cleanRecipientTag}.` });

  } catch (err) {
    if (connection) await connection.rollback();
    console.error(err);
    return res.status(500).json({ error: 'Transaction pipeline crashed processing peer credit.' });
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router
