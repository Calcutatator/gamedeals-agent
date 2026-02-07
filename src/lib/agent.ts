import { z } from "zod";
import { createAgentApp } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";

const agent = await createAgent({
  name: "gamedeals-agent",
  version: "1.0.0",
  description: "Video game deal finder across 30+ stores. Best prices, discounts, and Metacritic scores via CheapShark.",
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

const CS = "https://www.cheapshark.com/api/1.0";

function formatDeal(d: any) {
  return {
    title: d.title,
    salePrice: +d.salePrice,
    normalPrice: +d.normalPrice,
    savings: +((+d.savings).toFixed(0)),
    metacritic: d.metacriticScore ? +d.metacriticScore : null,
    steamRating: d.steamRatingPercent ? +d.steamRatingPercent : null,
    store: d.storeID,
    dealID: d.dealID,
  };
}

// 1. FREE: Overview - top 5 deals right now
addEntrypoint({
  key: "overview",
  description: "Free overview of top 5 game deals across all stores",
  input: z.object({}),
  price: "0",
  handler: async () => {
    const res = await fetch(`${CS}/deals?pageSize=5&sortBy=DealRating`);
    const deals: any[] = await res.json();
    return {
      output: {
        status: "succeeded",
        count: deals.length,
        deals: deals.map(formatDeal),
      },
    };
  },
});

// 2. PAID: Deals - filtered deal search
addEntrypoint({
  key: "deals",
  description: "Search game deals with filters for price, discount, and Metacritic score",
  input: z.object({
    maxPrice: z.number().min(0).max(100).default(15),
    minMetacritic: z.number().min(0).max(100).default(0),
    limit: z.number().min(1).max(30).default(15),
  }),
  price: "0.001",
  handler: async (ctx) => {
    const input = ctx.input as { maxPrice: number; minMetacritic: number; limit: number };
    let url = `${CS}/deals?upperPrice=${input.maxPrice}&pageSize=${input.limit}&sortBy=DealRating`;
    if (input.minMetacritic > 0) url += `&metacritic=${input.minMetacritic}`;
    const res = await fetch(url);
    const deals: any[] = await res.json();
    return {
      output: {
        status: "succeeded",
        count: deals.length,
        filters: { maxPrice: input.maxPrice, minMetacritic: input.minMetacritic },
        deals: deals.map(formatDeal),
      },
    };
  },
});

// 3. PAID: Search - find deals for a specific game
addEntrypoint({
  key: "search",
  description: "Search for deals on a specific game by title",
  input: z.object({
    title: z.string().min(1),
  }),
  price: "0.002",
  handler: async (ctx) => {
    const input = ctx.input as { title: string };
    const q = encodeURIComponent(input.title);
    const res = await fetch(`${CS}/games?title=${q}&limit=10`);
    const games: any[] = await res.json();
    return {
      output: {
        status: "succeeded",
        query: input.title,
        count: games.length,
        results: games.map((g) => ({
          name: g.external,
          cheapest: +g.cheapest,
          cheapestDealID: g.cheapestDealID,
          gameID: g.gameID,
          thumb: g.thumb,
        })),
      },
    };
  },
});

// 4. PAID: Stores - list all supported stores
addEntrypoint({
  key: "stores",
  description: "List all 30+ game stores tracked by the deals engine",
  input: z.object({}),
  price: "0.001",
  handler: async () => {
    const res = await fetch(`${CS}/stores`);
    const stores: any[] = await res.json();
    const active = stores.filter((s) => s.isActive === 1);
    return {
      output: {
        status: "succeeded",
        totalStores: active.length,
        stores: active.map((s) => ({
          id: s.storeID,
          name: s.storeName,
        })),
      },
    };
  },
});

// 5. PAID: Steals - games with highest discount percentages
addEntrypoint({
  key: "steals",
  description: "Biggest steals - games with the highest discount percentages right now",
  input: z.object({
    limit: z.number().min(1).max(30).default(15),
  }),
  price: "0.003",
  handler: async (ctx) => {
    const input = ctx.input as { limit: number };
    const res = await fetch(`${CS}/deals?pageSize=${input.limit}&sortBy=Savings`);
    const deals: any[] = await res.json();
    return {
      output: {
        status: "succeeded",
        count: deals.length,
        deals: deals.map(formatDeal),
      },
    };
  },
});

// 6. PAID: Report - comprehensive market report
addEntrypoint({
  key: "report",
  description: "Comprehensive game deals report with top deals, biggest discounts, and quality picks",
  input: z.object({}),
  price: "0.005",
  handler: async () => {
    const [topRes, stealsRes, qualityRes, storesRes] = await Promise.all([
      fetch(`${CS}/deals?pageSize=10&sortBy=DealRating`),
      fetch(`${CS}/deals?pageSize=10&sortBy=Savings`),
      fetch(`${CS}/deals?metacritic=85&upperPrice=10&pageSize=10&sortBy=DealRating`),
      fetch(`${CS}/stores`),
    ]);
    const top: any[] = await topRes.json();
    const steals: any[] = await stealsRes.json();
    const quality: any[] = await qualityRes.json();
    const stores: any[] = await storesRes.json();

    return {
      output: {
        status: "succeeded",
        summary: {
          activeStores: stores.filter((s) => s.isActive === 1).length,
        },
        topDeals: top.map(formatDeal),
        biggestDiscounts: steals.map(formatDeal),
        qualityPicks: quality.map(formatDeal),
      },
    };
  },
});

export { app };
