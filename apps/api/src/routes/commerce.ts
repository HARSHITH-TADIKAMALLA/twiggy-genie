import { Router, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth } from '../middleware/auth.js';
import type { UserRepository } from '../repositories/userRepo.js';
import type { CommerceService } from '../services/commerce.js';
import { GuardrailError } from '../services/guardrails.js';

const searchQuerySchema = z.object({
  city: z.string().trim().min(1).optional(),
  cuisine: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().int().positive().optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  includeClosed: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const menuQuerySchema = z.object({
  onlySafe: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  q: z.string().trim().min(1).optional(),
});

const addCartItemSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().positive().max(50).default(1),
});

const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

const placeOrderSchema = z.object({
  confirmationId: z.string().trim().min(1),
  confirmHighValue: z.boolean().optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
});

function handleError(res: Response, err: unknown): boolean {
  if (err instanceof GuardrailError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return true;
  }
  return false;
}

export function createCommerceRouter(
  commerceService: CommerceService,
  userRepo: UserRepository,
  jwtSecret: string
) {
  const router = Router();
  const requireAuth = createRequireAuth(userRepo, jwtSecret);

  router.get('/api/restaurants', requireAuth, async (req, res, next) => {
    try {
      const parsed = searchQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
        return;
      }
      const results = await commerceService.searchRestaurants(req.user!, {
        city: parsed.data.city,
        cuisine: parsed.data.cuisine,
        query: parsed.data.q,
        maxPrice: parsed.data.maxPrice,
        minRating: parsed.data.minRating,
        maxEtaMinutes: parsed.data.maxEta,
        minSpiceLevel: parsed.data.minSpice,
        maxSpiceLevel: parsed.data.maxSpice,
        includeClosed: parsed.data.includeClosed,
      });
      res.status(200).json({ restaurants: results });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.get('/api/restaurants/:id/menu', requireAuth, async (req, res, next) => {
    try {
      const parsed = menuQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
        return;
      }
      const menu = await commerceService.getMenu(req.user!, req.params.id, {
        onlySafe: parsed.data.onlySafe,
        maxPrice: parsed.data.maxPrice,
        minSpiceLevel: parsed.data.minSpice,
        maxSpiceLevel: parsed.data.maxSpice,
        query: parsed.data.q,
      });
      res.status(200).json(menu);
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.get('/api/cart', requireAuth, async (req, res, next) => {
    try {
      const cart = await commerceService.viewCart(req.user!);
      res.status(200).json({ cart });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.post('/api/cart/items', requireAuth, async (req, res, next) => {
    try {
      const parsed = addCartItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
        return;
      }
      const cart = await commerceService.addToCart(
        req.user!,
        parsed.data.dishId,
        parsed.data.quantity
      );
      res.status(200).json({ cart });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.patch('/api/cart/items/:dishId', requireAuth, async (req, res, next) => {
    try {
      const parsed = updateCartItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
        return;
      }
      const cart = await commerceService.updateCartItem(
        req.user!,
        req.params.dishId,
        parsed.data.quantity
      );
      res.status(200).json({ cart });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.delete('/api/cart/items/:dishId', requireAuth, async (req, res, next) => {
    try {
      const cart = await commerceService.removeFromCart(req.user!, req.params.dishId);
      res.status(200).json({ cart });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.delete('/api/cart', requireAuth, async (req, res, next) => {
    try {
      const cart = await commerceService.clearCart(req.user!);
      res.status(200).json({ cart });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.post('/api/orders/preview', requireAuth, async (req, res, next) => {
    try {
      const preview = await commerceService.previewOrder(req.user!);
      res.status(200).json({ preview });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.post('/api/orders', requireAuth, async (req, res, next) => {
    try {
      const parsed = placeOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
        return;
      }
      const order = await commerceService.placeOrder(
        req.user!,
        parsed.data.confirmationId,
        {
          confirmHighValue: parsed.data.confirmHighValue,
          deliveryAddress: parsed.data.deliveryAddress,
        }
      );
      res.status(201).json({ order });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.get('/api/orders', requireAuth, async (req, res, next) => {
    try {
      const orders = await commerceService.listOrders(req.user!);
      res.status(200).json({ orders });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.get('/api/orders/:id', requireAuth, async (req, res, next) => {
    try {
      const order = await commerceService.trackOrder(req.user!, req.params.id);
      res.status(200).json({ order });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.post('/api/orders/:id/cancel', requireAuth, async (req, res, next) => {
    try {
      const order = await commerceService.cancelOrder(req.user!, req.params.id);
      res.status(200).json({ order });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  router.post('/api/orders/:id/advance', requireAuth, async (req, res, next) => {
    try {
      const order = await commerceService.advanceOrderStatus(
        req.user!,
        req.params.id
      );
      res.status(200).json({ order });
    } catch (err) {
      if (!handleError(res, err)) next(err);
    }
  });

  return router;
}
