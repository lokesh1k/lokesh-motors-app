import { Router } from 'express';
import { getDb } from '../db/adapter.js';

const router = Router();

router.get('/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const asset = await db.get<{
      id: string;
      mime_type: string;
      data_base64: string;
    }>('SELECT id, mime_type, data_base64 FROM media_assets WHERE id = ?', [req.params.id]);

    if (!asset) {
      res.status(404).send('Asset not found');
      return;
    }

    const buf = Buffer.from(asset.data_base64, 'base64');
    res.setHeader('Content-Type', asset.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

export default router;
