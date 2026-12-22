// A Realtime channel with a name of its own. supabase-js hands back the
// existing channel when a name is still in use (another component watching
// the same thing, or one that's still closing), and adding a listener to
// that one throws. So every subscription gets a new name.
let count = 0;

export function newChannel(supabase, topic) {
  return supabase.channel(`${topic}:${++count}`);
}
