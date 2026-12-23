/**
 * Who the "Connect phones" page lists [ID: LOGIC-MELODIQ-CONNECTION-ROSTER] (#1268)
 *
 * Phones that came through the party room identify themselves with their player id, so a player and
 * their phone are one entry. Phones on the direct link are no players of the room.
 */
export interface RosterPhone {
  peerId: string;
  name: string;
  hue?: number;
  deviceId?: string;
}

interface RosterMember {
  id: string;
  name: string;
}

export interface RosterEntry {
  key: string;
  name: string;
  hue?: number;
  /** This device. */
  isMe: boolean;
  /** Whose role can be set; `null` while the player is in the room without a connected phone. */
  roleId: string | null;
}

export function connectionRoster(
  members: readonly RosterMember[],
  phones: readonly RosterPhone[],
  myId: string,
): RosterEntry[] {
  const idOf = (phone: RosterPhone) => phone.deviceId || phone.peerId;
  const byId = new Map(phones.map((phone) => [idOf(phone), phone]));
  const known = new Set(members.map((member) => member.id));
  return [
    ...members.map((member) => {
      const phone = byId.get(member.id);
      return {
        key: member.id,
        name: phone?.name ?? member.name,
        hue: phone?.hue,
        isMe: member.id === myId,
        roleId: phone ? member.id : null,
      };
    }),
    ...phones
      .filter((phone) => !known.has(idOf(phone)))
      .map((phone) => ({
        key: phone.peerId,
        name: phone.name,
        hue: phone.hue,
        isMe: false,
        roleId: idOf(phone),
      })),
  ];
}
