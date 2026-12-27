import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import { withTransaction } from '../config/db';
import { redis } from '../config/redis';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        method?: string;
        status?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        notes?: Record<string, string>;
      };
    };
  };
}

function getWebhookSecret(): string {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || secret.trim().length === 0) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RAZORPAY_WEBHOOK_SECRET must be set in production');
    }
    return 'whsec_dev_placeholder';
  }
  return secret;
}

function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string, secret: string): boolean {
  const expectedDigest = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  const expectedBuf = Buffer.from(expectedDigest, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

async function markWebhookProcessedIfNew(idempotencyKey: string): Promise<boolean> {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const result = await redis.set(idempotencyKey, '1', 'EX', 86400, 'NX');
    return result === 'OK';
  } catch {
    // Proceed cleanly if Redis is temporarily unavailable; DB updates are also idempotent
    return true;
  }
}

/**
 * POST /api/webhooks/razorpay
 * Verifies X-Razorpay-Signature using HMAC-SHA256 strictly over req.rawBody.
 */
router.post('/razorpay', asyncHandler(async (req: Request, res: Response) => {
  const signatureHeader = req.headers['x-razorpay-signature'];
  if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    res.status(400).json({ error: 'Missing X-Razorpay-Signature header' });
    return;
  }

  if (!req.rawBody || !Buffer.isBuffer(req.rawBody)) {
    res.status(400).json({ error: 'Raw request body unavailable for HMAC verification' });
    return;
  }

  const webhookSecret = getWebhookSecret();
  if (!verifyWebhookSignature(req.rawBody, signatureHeader, webhookSecret)) {
    res.status(401).json({ error: 'Invalid Razorpay webhook signature' });
    return;
  }

  const body = req.body as RazorpayWebhookPayload;
  const event = body.event || '';
  const paymentEntity = body.payload?.payment?.entity;
  const orderEntity = body.payload?.order?.entity;

  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
  const razorpayPaymentId = paymentEntity?.id || null;
  const paymentMethod = paymentEntity?.method || 'RAZORPAY_WEBHOOK';

  if (!razorpayOrderId) {
    res.status(200).json({ received: true, ignored: true, reason: 'No order_id in payload' });
    return;
  }

  const eventHeaderId =
    typeof req.headers['x-razorpay-event-id'] === 'string'
      ? req.headers['x-razorpay-event-id']
      : `${event}:${razorpayOrderId}:${razorpayPaymentId || 'none'}`;

  const isFirstDelivery = await markWebhookProcessedIfNew(`webhook:rzp:${eventHeaderId}`);
  if (!isFirstDelivery) {
    res.status(200).json({ received: true, deduplicated: true });
    return;
  }

  if (event === 'payment.captured' || event === 'order.paid') {
    const outcome = await withTransaction(async (client) => {
      const feeRes = await client.query<{ id: string; school_id: string }>(
        `UPDATE fee_invoices
         SET status = 'PAID',
             paid_paise = GREATEST(amount_paise + late_fee_paise - discount_paise, 0),
             razorpay_payment_id = COALESCE($1, razorpay_payment_id),
             payment_method = $2,
             paid_at = COALESCE(paid_at, NOW()),
             updated_at = NOW()
         WHERE razorpay_order_id = $3
           AND status <> 'PAID'
         RETURNING id, school_id`,
        [razorpayPaymentId, paymentMethod, razorpayOrderId]
      );

      if (feeRes.rowCount && feeRes.rowCount > 0) {
        return { target: 'fee_invoices', ...feeRes.rows[0] };
      }

      const checkoutRes = await client.query<{ id: string; school_id: string }>(
        `UPDATE marketplace_checkouts
         SET payment_status = 'PAID',
             razorpay_payment_id = COALESCE($1, razorpay_payment_id),
             paid_at = COALESCE(paid_at, NOW()),
             updated_at = NOW()
         WHERE razorpay_order_id = $2
           AND payment_status <> 'PAID'
         RETURNING id, school_id`,
        [razorpayPaymentId, razorpayOrderId]
      );

      if (checkoutRes.rowCount && checkoutRes.rowCount > 0) {
        return { target: 'marketplace_checkouts', ...checkoutRes.rows[0] };
      }

      return null;
    });

    res.status(200).json({ received: true, event, updated: outcome });
    return;
  }

  if (event === 'payment.failed') {
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE marketplace_checkouts
         SET payment_status = 'FAILED', updated_at = NOW()
         WHERE razorpay_order_id = $1 AND payment_status = 'PENDING'`,
        [razorpayOrderId]
      );
    });
    res.status(200).json({ received: true, event });
    return;
  }

  res.status(200).json({ received: true, event, ignored: true });
}));

export default router;
