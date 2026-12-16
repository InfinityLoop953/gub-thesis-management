"use client";

import { useState } from "react";
import { authInputClass } from "@/components/auth/form-styles";

type Member = { participationId: string; membershipId: string; name: string; leader: boolean };
type Destination = { id: string; name: string; available: boolean };

export function TransferPlanFields({ participants, destinations }: { participants: Member[]; destinations: Destination[] }) {
  const [selected, select] = useState("");
  const leader = participants.find(row => row.participationId === selected)?.leader;
  return <>
    <label className="block">Transferring student
      <select name="participant" className={authInputClass} value={selected} onChange={event => select(event.target.value)} required>
        <option value="">Choose a participant</option>
        {participants.map(row => <option value={row.participationId} key={row.participationId}>{row.name}{row.leader ? " (Leader)" : ""}</option>)}
      </select>
    </label>
    <label className="block">Destination team
      <select name="destination" className={authInputClass} required defaultValue="">
        <option value="">Choose a team</option>
        {destinations.map(row => <option value={row.id} key={row.id} disabled={!row.available}>{row.name}{row.available ? "" : " (Full)"}</option>)}
      </select>
    </label>
    {leader && <label className="block">Replacement source leader
      <select name="replacement" className={authInputClass} defaultValue="" required>
        <option value="">Choose a remaining participant</option>
        {participants.filter(row => row.participationId !== selected).map(row => <option key={row.membershipId} value={row.membershipId}>{row.name}</option>)}
      </select>
    </label>}
    <label className="block">Transfer reason<textarea className={authInputClass} name="reason" rows={3} required maxLength={2000} /></label>
  </>;
}
