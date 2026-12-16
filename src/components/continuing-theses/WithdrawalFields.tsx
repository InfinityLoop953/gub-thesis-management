"use client";

import { useState } from "react";
import { authInputClass } from "@/components/auth/form-styles";

type Member = { participationId: string; membershipId: string; name: string; leader: boolean };

export function WithdrawalFields({ participants }: { participants: Member[] }) {
  const [selected, select] = useState("");
  const selectedLeader = participants.find(row => row.participationId === selected)?.leader;
  return <>
    <label className="block">Withdrawing participant
      <select name="participant" className={authInputClass} value={selected} onChange={event => select(event.target.value)} required>
        <option value="">Choose a participant</option>
        {participants.map(row => <option value={row.participationId} key={row.participationId}>{row.name}{row.leader ? " (Leader)" : ""}</option>)}
      </select>
    </label>
    {selectedLeader && participants.length > 1 && <label className="block">Replacement leader
      <select name="replacement" className={authInputClass} defaultValue="" required>
        <option value="">Choose a remaining participant</option>
        {participants.filter(row => row.participationId !== selected).map(row => <option key={row.membershipId} value={row.membershipId}>{row.name}</option>)}
      </select>
    </label>}
    <label className="block">Withdrawal reason<textarea className={authInputClass} name="reason" rows={3} required maxLength={2000} /></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" name="consultation" value="yes" required />Appropriate offline academic consultation occurred.</label>
    <label className="flex gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required />I confirm this individual withdrawal.</label>
    {participants.length === 1 && <label className="flex gap-2 text-sm">
      <input type="checkbox" name="ending" value="yes" required />I confirm administrative ending when the final participant withdraws.
    </label>}
  </>;
}
