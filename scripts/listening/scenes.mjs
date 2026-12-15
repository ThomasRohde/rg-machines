// A few details are best seen with a closer lens. These views are used
// exclusively for cover art. Audio always follows the recording's own edit.
const cover={
  drops:{eye:[-.56,.61,.955],target:[0,.081,0],fov:28},
  glass:{eye:[-.493,.219,.137],target:[-.712,.133,0],fov:21},
  steel:{eye:[-.493,.219,.137],target:[-.712,.133,0],fov:21},
  funnel:{eye:[.29,.94,.198],target:[0,.371,0],fov:32},
  clock:{eye:[.509,.641,.59],target:[-.076,.319,.018],fov:28},
  water:{eye:[-.003,.47,.35],target:[-.245,.333,-.007],fov:37},
  wire:{eye:[.11,.482,.552],target:[-.19,.43,-.071],fov:46},
}

// The slugs also serve as stable references from the acoustic coverage matrix.
// A fixture can have an embedded WAV, a web mix made from a take, or a fresh
// workshop recording made once here and then replayed by both engines.
export const scenes = [
  ['toy', 'Midnight in the Toy Shop', 'Machines', 'Follow the little train past the penguin. The lid releases a ribbon of falling tiles.', 1.18],
  ['breakfast-bell', 'Breakfast Bell', 'Machines', 'Follow the glass marble through the switchback, the falling row and the final desk bell.', 1.67],
  ['room', 'Across the Room', 'Machines', 'Three long runs, a swinging gate and a bell. Track the marble through the camera cuts.', 5.2],
  ['curtain', 'The Curtain Call', 'Machines', 'Follow the chain from trolley to water, moving curtains and the final breath of air.', 9.66],
  ['drops', 'Three landing pads', 'Motion', 'Three separate landings. Glass meets maple, steel meets brass, then glass meets rubber.', .58],
  ['glass', 'Glass on maple', 'Motion', 'Listen to a glass marble start slowly, gather speed and strike the end block.', 1.42],
  ['steel', 'Steel on walnut', 'Motion', 'The same slope with a steel marble on walnut. Compare the grain and the sound at the stop.', 1.42],
  ['funnel', 'Through the funnel', 'Motion', 'A marble circles a brass funnel four times. Listen for the exit and the bounce below.', 1.93],
  ['turns', 'The Impossible Turn', 'Motion', 'Follow two marbles from the loop through a spiral to separate exits.', 2.15],
  ['roller', 'Rolling Chime', 'Motion', 'A wooden cylinder crosses a straight track and sets off a row of tiles. Listen for the tuned bar.', .58],
  ['domino', 'One row', 'Motion', 'One short row of tiles. Follow the individual taps into the quiet after the last fall.', .73],
  ['cascade', 'Four rows', 'Motion', 'Four closely spaced cascades overlap. Try to follow one line through the other three.', .65],
  ['striker', 'A pendulum and a bell', 'Resonance', 'Follow the strike into the long decay. Compare the same motion in two acoustic spaces.', .18],
  ['music', 'The Kitchen Orchestra', 'Resonance', 'Pick out the percussion, the five kalimba notes and the music box as the tones overlap.', 1.74],
  ['clock', 'The Clockmaker', 'Mechanisms', 'Listen for the spacing between marbles as the wound spring drives a Geneva wheel.', 2.05],
  ['wire', 'High Wire', 'Mechanisms', 'A loaded basket lifts a gate. Follow the marble over the trampoline to the doorstop.', .24],
  ['spring', 'A spring under load', 'Mechanisms', 'A short spring throws a brass weight. Listen to the rebound and the final settling.', .19],
  ['pencil', 'The Great Pencil Escape', 'Mechanisms', 'A rolling coin opens a wooden peg. Follow the pencil across the page to the case.', .94],
  ['breakfast', 'Breakfast Is Served', 'Mechanisms', 'Listen for the toaster release, the lid wobbling on its rim and the egg reaching the mug.', .76],
  ['water', 'One Last Drop', 'Water, air & power', 'Follow the waterwheel and channel. A rising cork sends a marble towards the chime.', 1.12],
  ['wind', 'A Gust of Wind', 'Water, air & power', 'Hear a fan blow through a shutter. A whistle sounds before a parachute drops on a chime.', .86],
  ['wish', 'Make a Wish', 'Water, air & power', 'A cup tips and pulls a rubber band. Listen for the bellows and the release of confetti.', .74],
  ['power', 'The Invisible Hand', 'Water, air & power', 'Separate the reed switch, motor and buzzer as a magnet completes the circuit.', 1.35],
].map(([id,title,group,detail,frame])=>({id,title,group,detail,frame,view:cover[id]}))

export const source = {
  'breakfast-bell':'examples/Breakfast Bell.rgfilm',
  room:'examples/Across the Room.rgfilm',
  curtain:'review/curtain.rgtake',
  roller:'examples/rolling-chime.rg.json',
}
export const midnightHash='03c1180e5fe386d7cd7737866cab487888b22f8f719dca34d8464c682b543018'
