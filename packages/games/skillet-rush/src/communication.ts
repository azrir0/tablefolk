import type { SkilletEvent, SkilletPublicState, SkilletTeam } from "./types.js";

/** Keep team coordination out of opposing and spectator views, including reconnect snapshots. */
export function kitchenView(state: SkilletPublicState, events: SkilletEvent[], team?: SkilletTeam) {
  if (state.config.mode !== "versus") return { publicState: state, events };

  const teammates = new Set(state.chefs.filter(c => c.team === team).map(c => c.userId));
  const visible = (event: SkilletEvent) => {
    switch (event.type) {
      case "TILE_PINGED":
      case "ORDER_CLAIMED":
        return event.team === team;
      case "ROLE_SET":
      case "CHEF_SHOUT":
        return teammates.has(event.actorId);
      default:
        return true;
    }
  };
  const teams = { ...state.teams };
  for (const kitchen of Object.values(teams)) {
    if (kitchen.team === team) continue;
    teams[kitchen.team] = {
      ...kitchen,
      orders: kitchen.orders.map(order => ({
        ...order, claimedByUserId: null, claimedByColor: null, claimedByName: null,
      })),
    };
  }

  return {
    publicState: {
      ...state,
      teams,
      chefs: state.chefs.map(c => c.team === team ? c : {
        ...c, roleTag: null, shoutText: null, shoutExpiresAtMs: 0,
      }),
      pings: state.pings.filter(p => p.team === team),
      recentEvents: state.recentEvents.filter(visible),
    },
    events: events.filter(visible),
  };
}
