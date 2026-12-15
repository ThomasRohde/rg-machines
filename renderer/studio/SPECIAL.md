# Instruments, mechanisms and fluid sound

[signals.tsv](src/special/signals.tsv) is the compiled routing table for all
105 workshop families declaring a mechanism signal. Its three columns are the
workshop kind, acoustic route and response. The full catalog also includes
contact-only parts, bell and chime. A mechanism signal does not always mean
that something struck a surface.

| Route | Count | Interpretation |
| --- | ---: | --- |
| instrument | 10 | Recorded attack or loose-piece collision. Bell and chime use this bank too, with their own hit types. |
| pulse | 29 | Catch, release, elastic recoil or other discrete reaction. |
| pose | 4 | Individual split-flap stops, a jack-in-the-box extension, a bellows stroke or a fan rotor. |
| air | 9 | Recorded wind catch or flight, shaped by the source or receiver motion. |
| circuit | 5 | Mechanical switch edges, a piston reaching a stop, brush and gear vibration or buzzer radiation. |
| water | 10 | Outlet flow, splash, changing vessel, overflow or a floating cork. |
| motion | 25 | The signal marks movement. The main dry-motion engine handles the sound. |
| contact | 8 | The milestone is silent. Contacts and rolling already describe what happened. |
| passive | 5 | A static magnetic field, charge or light adds no operating sound. |

The workshop's [signal recorder](../../src/props/world.ts) names the emitter
first. Either participant can be the instrument in a bell or chime contact.
The timing of each excitation comes from the recording. Every event and
control boundary is rounded once to the nearest 48 kHz output sample using
the edit speed. Pitch and damping are in acoustic seconds. The fan and motor
derive pitch from recorded shaft speed. Video FPS has no influence.

## Struck and plucked voices

[score.rs](src/special/score.rs) drives damped second-order modes with
double-precision feedback. Each note has a persistent state across overlapping
strikes. A second impulse adds to the oscillation already in progress.
Different simultaneous strikers contribute to the same mode. Quantized
duplicates on one exciter coalesce. There is no global voice budget.
Ringing notes occupy one mono work buffer per group. Only the current
emitter and note require storage, even under a cascade of simultaneous hits.

The desk bell uses a prominent rim pair, quieter button and cap modes and a
short pressure transient. The chime follows the workshop's calibrated
[bar frequency](../../src/physics/chime.ts) and a free-bar bending series.
The exact comb and tongue maps match [music.ts](../../src/props/music.ts).
The steel or brass shell influences sustain. An object's stable ID sets the
mode split. Measured strike velocity or impulse, striker material and point
of contact shape the modal amplitudes. Repeated taps retain the same tuning.
The bell or chime replaces the regular impact for that contact in the take.
The striker contributes three short modes from the same structural profile
used by the impact engine. This keeps the sound of the pendulum bob or a
marble underneath the longer ring. An overlapping group on a fixed or
pivoted instrument uses its initial strike position. The partial weights
and decay times are listening-oriented estimates.

A gong or cymbal builds a diffuse group of weaker modes after its first
plate response. The singing bowl has slow beats. The snare head has an
initial tension excursion with intermittent wire contact. Maraca grains
and tambourine pairs use small seeded collision clouds after recorded
[relative movement](../../src/props/music-world.ts). Free fall by itself
does not make the contents rattle.

## Moving mechanisms and air

[actions.rs](src/special/actions.rs) separates a pressure impulse, a bending
body and the opposing latch or spring. The escapement alternates between
pallet faces. The sign follows each recorded card reaching the stop. A
released jack with a blocked lid only sounds its catch. The spring sounds
after the platform starts to rise.

[circuit.rs](src/special/circuit.rs) reads the sparse [electrical
measurements](../../src/props/power-world.ts) in solver ticks. Reed and pad
clicks use the mechanical closure column on both edges. A motor needs
measured current and rotor travel. A solenoid needs a powered excursion and
a measured stop or return. A buzzer uses delivered output and authored pitch.
No mains hum is added.

[air.rs](src/special/air.rs) follows the [recorded rotor and piston
poses](../../src/props/wind-world.ts). Four blades set fan passage frequency.
The whistle and party blower must first receive an activation signal. The
first measured breath calibrates the transfer from source to receiver.
The edge tone has a stronger initial accent and recedes under a long jet.
Subsequent pressure is estimated from recorded movement. The recording
does not contain continuous receiver pressure after a vane redirects the
jet. Very fast rotations and strokes shorter than a pose interval can be
underestimated. Wind does not add arbitrary sound to stationary props.

## Liquid sound

[water.rs](src/special/water.rs) reads the 15 Hz [water record](../../src/props/water-world.ts).
Each flow or spill sample integrates the previous interval. Where available,
the first outlet signal prevents an early onset. A second source at the
receiver uses the workshop [outlet geometry](../../src/props/water-layout.ts)
and gravitational travel time rounded to solver ticks. An empty reservoir
does not generate a looping flow effect.

Flow drives a cloud of bubbles with radius-dependent frequency and damping,
a small upward sweep as bubbles reach the surface, and continuous coloured
turbulence. A variable filter tracks the air space above a filling container.
The wheel and screw use recorded angular travel. Drainage ends at the drain.
At the receiving surface some larger air pockets break up in pairs.
Bubble placement and sizes are statistical.
The receiving surface and waterfall distance use the recorded design.
Moving obstacles and the shape of the evolving stream are approximate.

## Validation

From `renderer/studio`, run
`cargo test --locked --release --lib special:: -- --nocapture`.
The suite checks all signal routes, idle silence, distinct nonzero responses,
unpowered and stalled cases, two simultaneous strikers amid 80,000 coincident
records, six edit speeds, authored pitch and overlapping notes, timed
switching, fluid arrivals, dry gaps and truncated final attacks.
Its small synthetic inputs are voice tests. The listening gallery uses
recorded takes, including Midnight in the Toy Shop, The Kitchen Orchestra,
One Last Drop and A Gust of Wind.

A separate release-worker stress check used the five-second striker score.
It repeated the initial bell hit across 67 independently identified pendulums
at 240 ticks/s until there were 80,000 active strikes. The worker finished in
8.84 seconds with a peak working set of 35.5 MiB on the development machine.
This intentionally extreme score tests resource use. It has no listening
value as a physical machine.

## Sound refinement, pass 1

The initial water had too much steady hiss. The sustained whistle covered
the fan. A light return of the pendulum was nearly as loud as the first hit.
We compared short mono auditions from the same recorded takes before and
after adjusting these models. The measurements below use the mean of the
two channels of each 48 kHz Studio master at normal speed, automatic
environment, room 65 and ambience 12. Spectral percentages use a
Hann-windowed power spectrum over the stated interval.

| Passage and measure | Initial | Pass 1 |
| --- | ---: | ---: |
| One Last Drop, 0.59–1.56 s, power above 4.5 kHz | 10.16% | 2.56% |
| Same stream, 90th to 10th percentile span of 10 ms RMS | 3.25 dB | 4.23 dB |
| A Gust of Wind, 2.34–3.07 s, power between 1010 and 1070 Hz | 70.20% | 19.71% |
| Pendulum, first 12 ms of strike one relative to strike three | 3.90 dB | 12.46 dB |

The quieter jet at the lip and stronger, intermittent bubbles at the
receiver make the running water more distinct. The fan remains audible
after the whistle attack, and the short bellows puffs in the curtain example
still speak separately. The pendulum's light third contact stays audible as
the earlier ring decays. These improvements justified keeping the changes.
The whistle still has a prominent pitched component and individual streams
are hard to separate in a full cascade. A further pass on these voices
would benefit from human listening feedback.

## Sound refinement, pass 3, tone bar

The second-pass roller example ended in a nearly pure tone. In A Gust of
Wind, what sounded like another whistle was the parachute landing on a
990 Hz tone bar. The take identifies both contacts precisely. The domino
struck the 880 Hz bar at 1.0083 s, and the parachute landed at 1.225 s.

The final pass retained the calibrated frequencies and attack times. It
reduced the level and sustain of the principal mode, added a faint coupled
response close to that mode, and brought out the upper bending and
torsional vibrations. The short soundbox transient is stronger over a
felt pad. Its position follows the [workshop shape](../../src/physics/chime.ts).

We compared the same takes and settings as above using pass 2 as the
baseline. Each power share covers a band of ±20 Hz about the named mode.

| Passage and mode | Pass 2 | Pass 3 |
| --- | ---: | ---: |
| Roller, 1.04–1.21 s, 880 Hz | 97.02% | 76.75% |
| Same interval, first upper bending mode at 2425 Hz | 2.86% | 22.45% |
| Roller, 1.21–1.60 s, 880 Hz | 99.05% | 88.88% |
| A Gust of Wind, 1.28–1.47 s, 990 Hz | 89.81% | 64.53% |

In the mono comparisons the roller example had a clearer metal strike
before the pitched tail. The softer parachute strike receded sooner into
the fan. Both bars retain a prominent sustained note. The new regression
test checks the onset, principal pitch and faster upper-mode decay at
three pitches and playback speeds. This was the final listening pass.

## Design references

All oscillators, transients, modal coefficients and stochastic textures here
are generated locally. No third-party recordings, impulse responses or
source code are embedded.

- Rossing and Perrin, [Vibrations of bells](https://www.sciencedirect.com/science/article/pii/0003682X8790082X)
  and Rossing, [Acoustics of Eastern and Western bells](https://www.jstage.jst.go.jp/article/ast1980/10/5/10_5_241/_article).
  These inform the distinction between shell modes and perceived pitch.
- Terwagne and Bush, [Tibetan singing bowls](https://arxiv.org/abs/1106.6348).
  Their work informs the rim-mode approach.
- Cook, [Shaker Controllers / PhISEM](https://soundlab.cs.princeton.edu/research/controllers/shakers/)
  and [the Synthesis ToolKit](https://github.com/thestk/stk).
  These are references for stochastic impact models.
- van den Doel, [Physically-based Models for Liquid Sounds](https://persianney.com/kvdoelcsubc/publications/tap05.pdf)
  and Zheng and James, [Harmonic Fluids](https://www.cs.columbia.edu/cg/pdfs/1375314239-harmonicfluids.pdf).
  The former supplies the bubble frequency, loss and rising-pitch relations.
  The recorded flow is sufficient to control an ensemble without a fluid solver.
- Fabre et al., [Aeroacoustics of Musical Instruments](https://doi.org/10.1146/annurev-fluid-120710-101031)
  and [NASA CR-72536, fan noise considerations](https://ntrs.nasa.gov/api/citations/19690022845/downloads/19690022845.pdf#page=14).
  These motivate the source-resonator split and a weak blade-passage component
  in broadband rotor noise.
