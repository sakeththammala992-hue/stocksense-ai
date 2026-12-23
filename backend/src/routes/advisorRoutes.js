const express = require('express');
const { z } = require('zod');
const env = require('../config/env');
const { Product, Batch, Supplier, PurchaseOrder, Alert } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { getExpiryStatus, calculateExpiryRisk, calculateReplenishmentRecommendation, round } = require('../utils/calculations');
const { getIncomingPoMap } = require('../services/inventoryEngine');

const router = express.Router();
router.use(authenticate);

async function buildLiveInventoryContext() {
  const [products, batches, suppliers, orders, alerts, incomingMap] = await Promise.all([
    Product.find({ active: true }).populate('supplier', 'name code leadTimeDays onTimeRate').lean(),
    Batch.find({ quantity: { $gt: 0 } }).sort({ expiryDate: 1 }).lean(),
    Supplier.find({ active: true }).lean(),
    PurchaseOrder.find({ status: { $in: ['pending', 'ordered'] } }).lean(),
    Alert.find({ acknowledged: false }).sort({ createdAt: -1 }).lean(),
    getIncomingPoMap(),
  ]);

  const now = new Date();
  const totalValue = round(
    products.reduce((s, p) => s + Number(p.usableStock || 0) * Number(p.unitCost || 0), 0),
    2
  );

  const batchesByProd = new Map();
  batches.forEach((b) => {
    const pid = String(b.product);
    if (!batchesByProd.has(pid)) batchesByProd.set(pid, []);
    batchesByProd.get(pid).push(b);
  });

  const lowStock = [];
  const reorderList = [];
  const expiryLines = [];

  products.forEach((p) => {
    const pBatches = batchesByProd.get(String(p._id)) || [];
    const leadTimeDays = p.leadTimeDays || p.supplier?.leadTimeDays || 7;
    const risk = calculateExpiryRisk(pBatches, p.avgDailyDemand, p.unitCost, p.sellingPrice, now);

    risk.batchRisks.forEach((br) => {
      if (br.daysToExpiry <= 15) {
        expiryLines.push(
          `- ${p.name} (${p.sku}) | Batch ${br.batchNumber} | Qty ${br.quantity} | ${
            br.daysToExpiry <= 0 ? `EXPIRED ${Math.abs(br.daysToExpiry)}d ago (BLOCKED)` : `${br.daysToExpiry}d left`
          } | Risk ${br.riskScore}/100 | AtRisk ${br.unitsAtRisk} ($${br.valueAtRisk}) | Action: ${br.recommendedAction}`
        );
      }
    });

    const futureAtRisk = risk.batchRisks
      .filter((r) => r.daysToExpiry > 0 && r.daysToExpiry <= Math.max(30, leadTimeDays * 2))
      .reduce((s, r) => s + r.unitsAtRisk, 0);

    const rec = calculateReplenishmentRecommendation({
      usableStock: p.usableStock || 0,
      incomingPoQty: incomingMap.get(String(p._id)) || 0,
      unitsAtRiskExpiring: futureAtRisk,
      avgDailyDemand: p.avgDailyDemand || 0,
      demandStdDev: p.demandStdDev || 0,
      leadTimeDays,
      leadTimeStdDev: p.leadTimeStdDev ?? 1.2,
      serviceLevelZ: p.serviceLevelZ || 1.65,
      orderingCost: p.orderingCost || 50,
      unitCost: p.unitCost || 10,
      holdingCostRate: p.holdingCostRate || 0.25,
      shelfLifeDays: p.shelfLifeDays || 180,
    });

    if (p.usableStock <= p.reorderPoint) {
      lowStock.push(
        `- ${p.name} (${p.sku}): usable=${p.usableStock}, expired=${p.expiredStock}, ROP=${p.reorderPoint}, SS=${p.safetyStock}, dailyDemand=${p.avgDailyDemand}`
      );
    }
    if (rec.needsReorder) {
      reorderList.push(
        `- ${p.name} (${p.sku}) [${rec.urgency.toUpperCase()}]: pos=${rec.inventoryPosition}, ROP=${rec.reorderPoint.value}, EOQ=${rec.eoq.value}, recommendedPO=${rec.recommendedOrderQty} ${p.unit} ($${rec.estimatedOrderCost}), shelfLifeCapped=${rec.shelfLifeCapApplied}, supplier=${p.supplier?.name || 'Unassigned'} (LT ${leadTimeDays}d)`
      );
    }
  });

  const supLines = suppliers.map(
    (s) => `- ${s.name} (${s.code}): LT=${s.leadTimeDays}d, onTime=${s.onTimeRate}%, rating=${s.rating}/5`
  );

  const poLines = orders.map(
    (o) => `- ${o.poNumber}: status=${o.status}, total=$${o.totalAmount}, items=${(o.items || []).map((i) => `${i.quantity}x ${i.sku}`).join(', ')}`
  );

  return [
    `SUMMARY: ${products.length} active SKUs | Usable Inventory Value: $${totalValue} | Active Alerts: ${alerts.length} | Open POs: ${orders.length}`,
    `\nLOW / OUT-OF-STOCK SKUs (${lowStock.length}):\n${lowStock.join('\n') || 'None'}`,
    `\nEXPIRED & EXPIRING <=15 DAYS BATCHES (${expiryLines.length}):\n${expiryLines.join('\n') || 'None'}`,
    `\nREPLENISHMENT RECOMMENDATIONS (${reorderList.length}):\n${reorderList.join('\n') || 'None'}`,
    `\nOPEN PURCHASE ORDERS:\n${poLines.join('\n') || 'None'}`,
    `\nSUPPLIERS:\n${supLines.join('\n') || 'None'}`,
  ].join('\n');
}

async function checkPythonAdvisor() {
  if (!env.AI_SERVICE_URL || (env.IS_VERCEL && env.AI_SERVICE_URL.includes('127.0.0.1'))) {
    return { online: false, configured: false };
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${env.AI_SERVICE_URL}/ai/status`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, configured: false };
    const data = await res.json();
    return { online: true, ...data };
  } catch {
    return { online: false, configured: false };
  }
}

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    const py = await checkPythonAdvisor();
    const nodeConfigured = Boolean(env.NVIDIA_API_KEY);
    res.json({
      configured: Boolean(py.configured || nodeConfigured),
      model: py.configured ? py.model : env.NVIDIA_MODEL,
      baseUrl: py.configured ? py.base_url : env.NVIDIA_BASE_URL,
      engine: py.configured
        ? 'python-openai-nvidia'
        : nodeConfigured
        ? 'node-nvidia-stream'
        : 'unconfigured',
      pythonServiceOnline: py.online,
      thinkingSupported: true,
    });
  })
);

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().min(1),
      })
    )
    .min(1),
  enableThinking: z.boolean().optional().default(true),
  includeInventoryContext: z.boolean().optional().default(true),
  temperature: z.number().min(0).max(2).optional().default(1),
  topP: z.number().min(0).max(1).optional().default(0.95),
  maxTokens: z.number().min(64).max(16384).optional().default(16384),
});

function writeSse(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`);
}

router.post('/chat', async (req, res) => {
  let body;
  try {
    body = chatSchema.parse(req.body);
  } catch (err) {
    return res.status(400).json({ error: 'Invalid chat request payload.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  try {
    const inventoryContext = body.includeInventoryContext
      ? await buildLiveInventoryContext()
      : null;

    const py = await checkPythonAdvisor();

    // Option 1: Proxy streaming SSE from Python FastAPI microservice (uses openai SDK)
    if (py.online && py.configured) {
      const upstream = await fetch(`${env.AI_SERVICE_URL}/ai/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: body.messages,
          inventory_context: inventoryContext,
          enable_thinking: body.enableThinking,
          temperature: body.temperature,
          top_p: body.topP,
          max_tokens: body.maxTokens,
        }),
      });

      if (!upstream.ok || !upstream.body) {
        writeSse(res, { type: 'error', error: `Python AI service returned HTTP ${upstream.status}` });
        return res.end();
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
      return res.end();
    }

    // Option 2: Direct streaming call from Node.js to NVIDIA OpenAI-compatible API
    if (!env.NVIDIA_API_KEY) {
      writeSse(res, {
        type: 'error',
        error:
          'NVIDIA_API_KEY is not configured yet. Add NVIDIA_API_KEY to backend/.env (or ai-service/.env locally, or Vercel Environment Variables in production) and restart.',
      });
      return res.end();
    }

    writeSse(res, {
      type: 'meta',
      model: env.NVIDIA_MODEL,
      engine: 'node-nvidia-stream',
      thinkingEnabled: body.enableThinking,
    });

    const systemPrompt = [
      'You are StockSense AI Advisor, a senior supply-chain analyst and inventory optimization specialist.',
      'Give clear, concise, actionable recommendations citing exact SKUs, batch numbers, quantities, Reorder Points (ROP), Safety Stock, EOQ, expiry days left, and FEFO actions from the live inventory context.',
      'Never recommend selling or issuing expired batches.',
      inventoryContext ? `\n--- LIVE INVENTORY CONTEXT ---\n${inventoryContext}` : '',
    ].join('\n');

    const nvidiaRes = await fetch(`${env.NVIDIA_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.NVIDIA_MODEL,
        messages: [{ role: 'system', content: systemPrompt }, ...body.messages],
        temperature: body.temperature,
        top_p: body.topP,
        max_tokens: body.maxTokens,
        chat_template_kwargs: { enable_thinking: body.enableThinking },
        stream: true,
      }),
    });

    if (!nvidiaRes.ok || !nvidiaRes.body) {
      const errText = await nvidiaRes.text().catch(() => '');
      writeSse(res, {
        type: 'error',
        error: `NVIDIA API error (${nvidiaRes.status}): ${errText.slice(0, 300) || nvidiaRes.statusText}`,
      });
      return res.end();
    }

    const reader = nvidiaRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const chunk = JSON.parse(dataStr);
          const choice = chunk.choices && chunk.choices[0];
          if (!choice || !choice.delta) continue;
          if (choice.delta.reasoning_content) {
            writeSse(res, { type: 'reasoning', text: choice.delta.reasoning_content });
          }
          if (choice.delta.content !== undefined && choice.delta.content !== null) {
            writeSse(res, { type: 'content', text: choice.delta.content });
          }
        } catch {
          // ignore malformed partial SSE chunk
        }
      }
    }

    writeSse(res, { type: 'done' });
    res.end();
  } catch (err) {
    writeSse(res, { type: 'error', error: err.message || 'Streaming advisor request failed.' });
    res.end();
  }
});

module.exports = router;
