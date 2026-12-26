export interface UserOption { id: number; username: string; display_name: string | null }

// Options of an assignee <select>: nobody, the signed-in user, then all other users.
export function AssigneeOptions({ users, meId }: { users: UserOption[]; meId: number }) {
  const name = (u: UserOption) => u.display_name || u.username;
  const me = users.find((u) => u.id === meId);
  return (
    <>
      <option value="">Unassigned</option>
      {me && <option value={me.id}>{`${name(me)} (me)`}</option>}
      {users.filter((u) => u.id !== meId).map((u) => <option key={u.id} value={u.id}>{name(u)}</option>)}
    </>
  );
}
