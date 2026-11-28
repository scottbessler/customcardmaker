// Reminder text for the common keyword abilities, for the picker on the rules text. `XX`, `N`
// and `{X}` are values the author fills in. Offered only: nothing reads these but the picker.

export const REMINDERS = [
  ["Cascade", "When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order."],
  ["Convoke", "Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color."],
  ["Crew N", "Tap any number of untapped creatures you control with total power N or more: This Vehicle becomes an artifact creature until end of turn."],
  ["Cycling {X}", "{X}, Discard this card: Draw a card."],
  ["Deathtouch", "Any amount of damage this deals to a creature is enough to destroy it."],
  ["Defender", "This creature can't attack."],
  ["Delve", "Each card you exile from your graveyard while casting this spell pays for {1}."],
  ["Double strike", "This creature deals both first-strike and regular combat damage."],
  ["Equip {X}", "{X}: Attach to target creature you control. Equip only as a sorcery."],
  ["Fear", "This creature can't be blocked except by artifact creatures and/or black creatures."],
  ["First strike", "This creature deals combat damage before creatures without first strike."],
  ["Flash", "You may cast this spell any time you could cast an instant."],
  ["Flashback {X}", "You may cast this card from your graveyard for its flashback cost. Then exile it."],
  ["Flying", "This creature can't be blocked except by creatures with flying or reach."],
  ["Haste", "This creature can attack and {T} as soon as it comes under your control."],
  ["Hexproof", "This permanent can't be the target of spells or abilities your opponents control."],
  ["Indestructible", "Damage and effects that say \"destroy\" don't destroy this permanent."],
  ["Infect", "This creature deals damage to creatures in the form of -1/-1 counters and to players in the form of poison counters."],
  ["Intimidate", "This creature can't be blocked except by artifact creatures and/or creatures that share a color with it."],
  ["Kicker {X}", "You may pay an additional {X} as you cast this spell."],
  ["Lifelink", "Damage dealt by this creature also causes you to gain that much life."],
  ["Menace", "This creature can't be blocked except by two or more creatures."],
  ["Persist", "When this creature dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on it."],
  ["Prowess", "Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn."],
  ["Reach", "This creature can block creatures with flying."],
  ["Scry N", "Look at the top N cards of your library, then put any number of them on the bottom and the rest on top in any order."],
  ["Shroud", "This permanent can't be the target of spells or abilities."],
  ["Skulk", "This creature can't be blocked by creatures with greater power."],
  ["Surveil N", "Look at the top N cards of your library, then put any number of them into your graveyard and the rest on top in any order."],
  ["Trample", "This creature can deal excess combat damage to the player or planeswalker it's attacking."],
  ["Undying", "When this creature dies, if it had no +1/+1 counters on it, return it to the battlefield under its owner's control with a +1/+1 counter on it."],
  ["Vigilance", "Attacking doesn't cause this creature to tap."],
  ["Ward {X}", "Whenever this permanent becomes the target of a spell or ability an opponent controls, counter it unless that player pays {X}."],
  ["Wither", "This deals damage to creatures in the form of -1/-1 counters."],
];

/** The ones whose name or text has what was typed in it, names first. */
export function remindersMatching(query) {
  const needle = String(query).trim().toLowerCase();
  if (!needle) return REMINDERS;
  const named = REMINDERS.filter(([name]) => name.toLowerCase().includes(needle));
  return [...named, ...REMINDERS.filter((entry) => !named.includes(entry) && entry[1].toLowerCase().includes(needle))];
}
