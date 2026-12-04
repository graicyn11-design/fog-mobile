// People in servers: roles (for role colors), members (nicknames, roles, online status), the
// Discord-style member list, and everyone's online status and custom status as Flackle reports it.

import { create } from "zustand";

import { toPresence, toUser } from "./flackle/normalize";
import type { Id, Member, MemberList, Presence, Role, User } from "./flackle/types";
import { tapFrames, useChat } from "./store";

export interface ServerPeople {
  roles: Record<Id, Role>;
  members: Record<Id, Member>;
  /** The member list for the channel it was loaded for. */
  list?: { channelId: Id; sections: MemberList["sections"]; total: number };
  rolesLoaded: boolean;
  /** Next page of /members to load, or -1 when there are no more. */
  nextOffset: number;
  loadingMore: boolean;
}

/** What someone is listening to (Flackle shares Spotify, Apple Music, TIDAL, Deezer, Amazon Music). */
export interface Activity {
  app?: string;
  title?: string;
  artist?: string;
  album?: string;
  playing: boolean;
  artUrl?: string;
  durationMs?: number;
  positionMs?: number;
  at: number;
}

const APP_NAMES: Record<string, string> = { spotify: "Spotify", apple_music: "Apple Music", amazon_music: "Amazon Music", deezer: "Deezer", tidal: "TIDAL" };
export const appName = (app?: string) => (app ? APP_NAMES[app] ?? app : "Music");

export function toActivity(userId: string, a: any): Activity | null {
  if (!a || typeof a !== "object") return null;
  const t = a.track ?? a;
  const title = t.title ?? t.name ?? a.details;
  if (!title) return null;
  return {
    app: a.app ?? a.source ?? a.platform ?? undefined,
    title: String(title),
    artist: t.artist ?? t.artists ?? a.state ?? undefined,
    album: t.album ?? undefined,
    playing: a.playing !== false && a.paused !== true,
    artUrl: a.art_key ? `https://flackle.com/api/users/by-id/${userId}/activity-art?k=${encodeURIComponent(a.art_key)}` : a.art_url ?? a.art ?? undefined,
    durationMs: Number(a.duration_ms ?? t.duration_ms) || undefined,
    positionMs: Number(a.position_ms ?? t.position_ms) || undefined,
    at: Date.parse(a.updated_at ?? "") || Date.now(),
  };
}

interface PeopleStore {
  byServer: Record<Id, ServerPeople>;
  /** What people are listening to right now. */
  activities: Record<Id, Activity>;
  /** Online status by user, from member lists, friends and live updates. */
  presence: Record<Id, Presence>;
  /** Latest profile details by user (custom status, bio, banner), from any source. */
  profiles: Record<Id, Partial<User> & { bio?: string }>;
  loadList(serverId: Id, channelId: Id): Promise<void>;
  loadRoles(serverId: Id): Promise<void>;
  loadMore(serverId: Id): Promise<void>;
  /** Asks for these people's roles in a server (for role colors), loading any not known yet. */
  want(serverId: Id, userIds: Id[]): void;
  loadFriends(): Promise<void>;
  reset(): void;
}


const empty = (): ServerPeople => ({ roles: {}, members: {}, rolesLoaded: false, nextOffset: 0, loadingMore: false });

// People already asked for (found or not), so each is fetched once.
const asked = new Set<string>();
const queue = new Map<Id, Set<Id>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export const usePeople = create<PeopleStore>()((set, get) => {
  const patchServer = (serverId: Id, fn: (sp: ServerPeople) => Partial<ServerPeople>) =>
    set((s) => {
      const cur = s.byServer[serverId] ?? empty();
      return { byServer: { ...s.byServer, [serverId]: { ...cur, ...fn(cur) } } };
    });

  const addMembers = (serverId: Id, list: Member[]) => {
    if (!list.length) return;
    patchServer(serverId, (sp) => {
      const members = { ...sp.members };
      for (const m of list) members[m.user.id] = m;
      return { members };
    });
    set((s) => {
      const presence = { ...s.presence };
      const profiles = { ...s.profiles };
      for (const m of list) {
        if (m.presence) presence[m.user.id] = m.presence;
        profiles[m.user.id] = { ...profiles[m.user.id], ...stripEmpty(m.user) };
      }
      return { presence, profiles };
    });
  };

  const flush = async () => {
    flushTimer = null;
    const b = useChat.getState().backend;
    if (!b?.member) return;
    const jobs: [Id, Id][] = [];
    for (const [sid, ids] of queue) for (const id of ids) jobs.push([sid, id]);
    queue.clear();
    // A few at a time, so a busy channel doesn't flood Flackle.
    for (let i = 0; i < jobs.length; i += 4) {
      const got = await Promise.all(jobs.slice(i, i + 4).map(([sid, uid]) => b.member!(sid, uid).then((m) => [sid, m] as const)));
      for (const [sid, m] of got) if (m) addMembers(sid, [m]);
    }
  };

  return {
    byServer: {},
    activities: {},
    presence: {},
    profiles: {},

    async loadRoles(serverId) {
      const b = useChat.getState().backend;
      if (!b?.roles || get().byServer[serverId]?.rolesLoaded) return;
      patchServer(serverId, () => ({ rolesLoaded: true }));
      try {
        const roles = await b.roles(serverId);
        patchServer(serverId, () => ({ roles: Object.fromEntries(roles.map((r) => [r.id, r])) }));
      } catch {
        patchServer(serverId, () => ({ rolesLoaded: false }));
      }
    },

    async loadList(serverId, channelId) {
      const b = useChat.getState().backend;
      if (!b?.memberList) return get().loadRoles(serverId);
      try {
        const list = await b.memberList(serverId, channelId);
        if (list.roles.length) patchServer(serverId, () => ({ roles: Object.fromEntries(list.roles.map((r) => [r.id, r])), rolesLoaded: true }));
        addMembers(serverId, list.members);
        patchServer(serverId, () => ({ list: { channelId, sections: list.sections, total: list.total } }));
      } catch {
        await get().loadRoles(serverId);
      }
    },

    async loadMore(serverId) {
      const b = useChat.getState().backend;
      const sp = get().byServer[serverId] ?? empty();
      if (!b?.members || sp.loadingMore || sp.nextOffset < 0) return;
      patchServer(serverId, () => ({ loadingMore: true }));
      try {
        const page = await b.members(serverId, sp.nextOffset);
        addMembers(serverId, page);
        patchServer(serverId, (cur) => ({ loadingMore: false, nextOffset: page.length < 50 ? -1 : cur.nextOffset + page.length }));
      } catch {
        patchServer(serverId, () => ({ loadingMore: false }));
      }
    },

    want(serverId, userIds) {
      const sp = get().byServer[serverId];
      if (!sp?.rolesLoaded) void get().loadRoles(serverId);
      for (const id of userIds) {
        const k = `${serverId}:${id}`;
        if (asked.has(k) || sp?.members[id]) continue;
        asked.add(k);
        const q = queue.get(serverId) ?? new Set<Id>();
        q.add(id);
        queue.set(serverId, q);
      }
      if (queue.size && !flushTimer) flushTimer = setTimeout(flush, 400);
    },

    async loadFriends() {
      const b: any = useChat.getState().backend;
      if (b?.kind !== "live") return;
      try {
        const json = await b.rest.request("/api/friends");
        const list: any[] = Array.isArray(json) ? json : Array.isArray(json?.friends) ? json.friends : [];
        set((s) => {
          const presence = { ...s.presence };
          const profiles = { ...s.profiles };
          for (const f of list) {
            if (f?.id == null) continue;
            const id = String(f.id);
            const p = toPresence(f.status) ?? (f.is_online ? "online" : "offline");
            presence[id] = p;
            profiles[id] = { ...profiles[id], ...stripEmpty(toUser(f)) };
          }
          return { presence, profiles };
        });
      } catch {}
    },

    reset() {
      asked.clear();
      cardTried.clear();
      queue.clear();
      set({ byServer: {}, presence: {}, profiles: {}, activities: {} });
    },
  };
});

function stripEmpty<T extends object>(o: T): Partial<T> {
  const out: any = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "" && !(k === "username" && v === "unknown")) out[k] = v;
  return out;
}

/** The roles a member has, most important first (without @everyone). */
export function rolesOf(sp: ServerPeople | undefined, userId: Id): Role[] {
  const m = sp?.members[userId];
  if (!sp || !m) return [];
  return m.roleIds
    .map((id) => sp.roles[id])
    .filter((r): r is Role => !!r && !r.everyone)
    .sort((a, b) => b.position - a.position);
}

/** A member's name color: their most important role that has a color, like Discord. */
export function roleColorOf(sp: ServerPeople | undefined, userId: Id): string | undefined {
  return rolesOf(sp, userId).find((r) => r.color)?.color;
}

const cardTried = new Set<string>();

/**
 * Flackle's profile card (bio and the rest), when it answers. Tried once per person; until it
 * works the profile shows what members, friends and live updates provide.
 */
export async function fetchProfileCard(userId: Id, serverId?: Id) {
  const b: any = useChat.getState().backend;
  if (b?.kind !== "live" || cardTried.has(userId)) return;
  cardTried.add(userId);
  try {
    const json: any = await b.rest.request(`/api/users/${encodeURIComponent(userId)}/card${serverId ? `?server_id=${serverId}` : ""}`);
    const raw = json?.user ?? json?.profile ?? json;
    if (!raw || typeof raw !== "object") return;
    const bio = [json?.bio, raw.bio, json?.profile?.bio].find((x) => typeof x === "string");
    const u = toUser({ ...raw, id: userId });
    usePeople.setState((s) => ({ profiles: { ...s.profiles, [userId]: { ...s.profiles[userId], ...stripEmpty(u), ...(bio ? { bio } : {}) } } }));
    const st = toPresence(raw.status ?? raw.presence);
    if (st) usePeople.setState((s) => ({ presence: { ...s.presence, [userId]: st } }));
  } catch {
    // Not available; the profile still shows everything else.
  }
}

export const PRESENCE_LABEL: Record<Presence, string> = { online: "Online", idle: "Idle", dnd: "Do Not Disturb", offline: "Offline" };

// Live updates: someone's status changed, or they edited their profile.
tapFrames.add((f) => {
  const p: any = f.payload ?? {};
  if (f.type === "hello") {
    // The first frame lists who's online and what they're listening to.
    const presence: Record<Id, Presence> = {};
    const acts: Record<Id, Activity> = {};
    const eachOf = (v: any, fn: (id: string, x: any) => void) => {
      if (Array.isArray(v)) v.forEach((x) => x && fn(String(x.user_id ?? x.id ?? ""), x));
      else if (v && typeof v === "object") Object.entries(v).forEach(([id, x]) => fn(id, x));
    };
    eachOf(p.presences, (id, x) => {
      const st = toPresence(typeof x === "string" ? x : x?.status);
      if (id && st) presence[id] = st;
    });
    eachOf(p.activities, (id, x) => {
      const a = toActivity(id, x?.activity ?? x);
      if (id && a) acts[id] = a;
    });
    usePeople.setState((s) => ({ presence: { ...s.presence, ...presence }, activities: { ...s.activities, ...acts } }));
    return;
  }
  if (f.type === "activity_update") {
    const id = p.user_id ?? p.user?.id;
    if (id == null) return;
    const a = toActivity(String(id), p.activity ?? p);
    usePeople.setState((s) => {
      const activities = { ...s.activities };
      if (a) activities[String(id)] = a;
      else delete activities[String(id)];
      return { activities };
    });
    return;
  }
  if (f.type === "presence_update") {
    const id = p.user_id ?? p.user?.id;
    const st = toPresence(p.status ?? p.presence);
    if (id != null && st) usePeople.setState((s) => ({ presence: { ...s.presence, [String(id)]: st } }));
    return;
  }
  if (f.type === "user_update") {
    const id = p.user_id ?? p.id ?? p.user?.id;
    if (id == null) return;
    const u = toUser({ ...(p.user ?? p), id });
    const extra: { bio?: string } = typeof p.bio === "string" ? { bio: p.bio } : {};
    usePeople.setState((s) => ({ profiles: { ...s.profiles, [String(id)]: { ...s.profiles[String(id)], ...stripEmpty(u), ...extra } } }));
  }
});

// Signed out or switched accounts: forget everyone. Signed in: load friends' online status.
useChat.subscribe((s, prev) => {
  if (s.backend === prev.backend) return;
  usePeople.getState().reset();
  if (s.backend) setTimeout(() => void usePeople.getState().loadFriends(), 1500);
});
