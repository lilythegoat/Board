import { api } from "./client";
import type { Snowflake } from "./types";
import type { ShopItem } from "./boardplus";

/** One Cookie rain drop in a channel. */
export interface CookieRainDrop {
  id: Snowflake;
  channel_id: Snowflake;
  amount: number;
  created_at: number;
  expires_at: number;
  claimed_by: Snowflake;
  claimed_at: number;
}

/** One line of an account's Cookie history; amount is signed from its side. */
export interface CookieTransaction {
  id: Snowflake;
  kind: string;
  amount: number;
  counterparty_id: Snowflake;
  ref_id: number;
  note: string;
  created_at: number;
}

/** Today's discounted shop item, picked by the day. */
export interface ShopDeal {
  item: ShopItem;
  deal_price: number;
  discount_percent: number;
  date: string;
}

/** One Cookie raffle, plus the caller's tickets. */
export interface RaffleState {
  raffle: {
    id: Snowflake;
    ticket_price: number;
    status: string;
    pot: number;
    winner_id: Snowflake;
    created_at: number;
    ends_at: number;
    drawn_at: number;
  } | null;
  my_tickets: number;
  total_tickets: number;
}

/** A server's Cookie goal and how far members have got toward it. */
export interface ServerGoal {
  server_id: Snowflake;
  target: number;
  raised: number;
  donors: number;
  created_by: Snowflake;
  created_at: number;
  completed_at: number;
}

/** The Board 40 Cookies backend (api/board40_cookies.go). */
export const board40 = {
  history(): Promise<{ transactions: CookieTransaction[] }> {
    return api.request("GET", "/cookies/history");
  },
  rainActive(channelId: Snowflake): Promise<{ drop: CookieRainDrop | null }> {
    return api.request("GET", `/channels/${channelId}/rain`);
  },
  claimRain(dropId: Snowflake): Promise<{ amount: number; balance: number; claimed: boolean }> {
    return api.request("POST", `/cookies/rain/${dropId}/claim`);
  },
  tipMessage(messageId: Snowflake, amount: number): Promise<{ balance: number; recipient_balance: number }> {
    return api.request("POST", `/messages/${messageId}/tip`, { amount });
  },
  deal(): Promise<ShopDeal> {
    return api.request("GET", "/shop/deal");
  },
  buyDeal(): Promise<{ balance: number; granted: string }> {
    return api.request("POST", "/shop/deal/buy");
  },
  raffleCurrent(): Promise<RaffleState> {
    return api.request("GET", "/raffles/current");
  },
  createRaffle(): Promise<RaffleState["raffle"]> {
    return api.request("POST", "/raffles");
  },
  buyRaffleTickets(raffleId: Snowflake, count: number): Promise<{ balance: number; pot: number }> {
    return api.request("POST", `/raffles/${raffleId}/tickets`, { count });
  },
  drawRaffle(raffleId: Snowflake): Promise<RaffleState["raffle"]> {
    return api.request("POST", `/raffles/${raffleId}/draw`);
  },
  goal(serverId: Snowflake): Promise<{ goal: ServerGoal | null }> {
    return api.request("GET", `/servers/${serverId}/goal`);
  },
  setGoal(serverId: Snowflake, target: number): Promise<{ goal: ServerGoal }> {
    return api.request("POST", `/servers/${serverId}/goal`, { target });
  },
  donateGoal(serverId: Snowflake, amount: number): Promise<{ goal: ServerGoal; balance: number }> {
    return api.request("POST", `/servers/${serverId}/goal/donate`, { amount });
  },
};
