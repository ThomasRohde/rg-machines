# Workshop and RG Render coverage

The workshop in [src/model.ts](../src/model.ts) defines 130 kinds.
At the start of this review (`e7ff9a1`, 15 December 2026), only
eight had file adapters and the straight ramp was missing. The table
records the current state. The numbered reviews below it document
the defects, repairs and checks in each batch.

**Complete on `codex/rg-render-full-catalog`**. All 130 kinds have adapters
and passed visual review in the workshop and both workers. The catalog
checks cover all 411 preset and finish combinations. No kinds remain unsupported.
Keep local evidence under `output/catalog`. Preserve the original
Midnight in the Toy Shop.rgtake (SHA-256
`03c1180e5fe386d7cd7737866cab487888b22f8f719dca34d8464c682b543018`).
Regression target is 11 parts, 17 tracks, 18 signals and 20 impacts over 4.6 s.
The final review below distinguishes replay of this file from simulating its design again.

Run `npm test` to check the inventory against the model and film reader.
Only mark a row accepted after checking workshop, OptiX and Cycles images,
mechanical clearances, motion and film round trips. Record exceptions explicitly.

Kind | Gadget | Workshop geometry | Render geometry & finish | Motion | Mechanism / event | OptiX | Cycles | Tests | Visual review | Defects / notes
--- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---
`marble` | Marble | closed fused ribbon | shared mesh | rolling | impact and roll | reviewed | reviewed | edge closure, drop and roll | accepted | wood, lacquer, steel and glass
`ramp` | Ramp | fitted trestles, swept channel | shared mesh | fixed | straight, S and switchback | reviewed | reviewed | both signs, grade, roll | accepted | v1 designs stay readable
`domino` | Dominoes | inlaid divider and dishes | shared mesh | independent tiles | chain reaction | reviewed | reviewed | pip order, run and tip | accepted | grain and contrast on both faces
`lever` | Lever | paired trestles and bearings | shared mesh | hinge | weight launch and tile transfer | reviewed | reviewed | pivot spacing and launch | accepted | clear centre channel
`weight` | Weight | turned shoulder, foot and knob | shared profiles | dynamic | multi-surface contact | reviewed | reviewed | light, heavy, rim, button | accepted | five collider regions, retained body origin
`pendulum` | Pendulum | pivot sleeve, post, ferrule and bob | shared mesh | hinge | swing and bell strike | reviewed | reviewed | period, yaw, rod and axle | accepted | sleeve turns around fixed pin
`bell` | Bell | turned lip and vaulted shell | shared mesh | fixed | rim, crown and button | reviewed | reviewed | curved contact, chain and strike | accepted | shared shell profile
`support` | Support | flush screws, tails and shoes | shared mesh | fixed | ledge contact | reviewed | reviewed | bounds and edge tumble | accepted | shelves, blocks and tall plates
`roller` | Roller | turned drum with inlaid ends | shared mesh | roll | rolling chime and tiles | reviewed | reviewed | radius and rolling chain | accepted | flush markers
`chime` | Chime bar | bar, layered pads and soundbox | shared mesh | fixed | tuned contact | reviewed | reviewed | bar, pitch and strike | accepted | flush countersunk seats
`candle` | Birthday candle | helical inlay, turned cup and wick | shared mesh | luminous core, flame, light, smoke | air threshold and sound | reviewed | reviewed | lights, celebration, Share | accepted | wick-centred lean and tapered wisp
`band` | Rubber band | continuous round returns and brass ends | shared mesh | sag, strain and stud tracking | tension and damping | reviewed | reviewed | 120 Hz clearance, slack and coupled shots | accepted | seated on plinth, closed loop seam
`bellows` | Squeeze bellows | leather folds and open brass throat | shared mesh | five pleats between moving boards | spring and air jet | reviewed | reviewed | heavy press, cup, gust and curtain | accepted | kept load and nozzle outside moving stock
`cup` | Tipping cup | brass lip, flush graduations, twin trunnions | shared mesh | fitted angular stops | spring and tip signal | reviewed | reviewed | sweep, marble contact, dense replay | accepted | cleared trough, stopped corner above sole
`pinwheel` | Paper pinwheel | folds, ribs, eye, spindle | shared mesh | hinged wheel + striker | axial flow and drag | reviewed | reviewed | vane hulls, yaw + coast | accepted | seated striker, closed leaves
`bolt` | Sliding bolt | bored bronze guides with brass bushes | shared mesh | axial travel, twin stops | drag and slide signal | reviewed | reviewed | pendulum impact and clearances | accepted | fitted handle and post at full stroke
`spool` | Thread spool | bored flanges, continuous helical winding | shared mesh | roll | rolling contacts | reviewed | reviewed | hole, rims, strike | accepted | recessed paper labels
`blower` | Party blower | mouthpiece + spiral | shared mesh | live striped curl | air + advancing colliders | reviewed | reviewed | reach, roll, domino line | accepted | unrolls and returns in contact
`flag` | Pop-up flag | bored guide + inlay | shared mesh | latched slider | threshold + spring | reviewed | reviewed | centre, rim, latch, gap | accepted | contained drift and loading
`confetti` | Confetti cannon | rolled rim, set badge and follower | shared mesh | 64 paper slips and rising pad | impulse threshold and sound | reviewed | reviewed | particles, celebration, Share | accepted | recorded cue and deterministic drift
`coin` | Coin | rounded milled edge with inset relief | shared mesh | roll and tumble | rolling contacts | reviewed | reviewed | thickness and transfer | accepted | relief fits the width
`pencil` | Hexagonal pencil | inlaid faces, graphite and brass | shared mesh | tumble | repeated edge contact | reviewed | reviewed | tumble and ferrule | accepted | hexagonal crimp, tapered contact
`eraser` | Rubber eraser | wrapped rubber with sleeve | shared mesh | slide | friction brake | reviewed | reviewed | brake and wrap | accepted | size limits
`ruler` | Folding ruler | inlaid two-millimetre scales and end guards | shared mesh | fold and bearing | joint friction and swing | reviewed | reviewed | hold, fall and angle edit | accepted | loaded and free stops
`clothespin` | Clothespin | relieved timber, seated rubber pad and torsion spring | shared mesh | spring winds with the jaw | jaw release | reviewed | reviewed | clearance, limits and seek | accepted | heel stop scaled to arm
`stapler` | Stapler | fitted handle and staple track | shared mesh | rotating driver | snap and rebound | reviewed | reviewed | press and return | accepted | pivot and stop
`book` | Hardback book | bound pages, ribbon and printed atlas | shared mesh | fixed | incline and step down | reviewed | reviewed | tilt, snap and overhang | accepted | equal board overhang
`tape` | Roll of tape | layered paper roll and open bore | shared mesh | rolling annulus | roll and collision | reviewed | reviewed | bore and radius | accepted | smooth crown
`pen` | Retractable pen | sprung button and retracting nib | shared mesh | linear stroke | click detent | reviewed | reviewed | stroke and seating | accepted | through-bored stock
`pencilcase` | Hinged pencil case | lined tray, lock and flush name card | shared mesh | hinge and rotating lock | impact threshold, close signal | reviewed | reviewed | hold, release and sound | accepted | knuckles on common pin
`funnel` | Conical funnel | turned, beaded shell | shared mesh | fixed | gravity, open throat | reviewed | reviewed | guides, pass / catch | accepted | seated rim, true outlet
`spiral` | Spiral chute | clear guards, fitted spokes and mast | shared mesh | fixed, rolling marble | entry and exit | reviewed | reviewed | acrylic, turns | accepted | removed wall strikes, fitted steep starts
`bank` | Banked corner | inlaid bank, fitted piers | shared mesh | fixed | quarter turn | reviewed | reviewed | guides, flat / banked | accepted | pier cut into soffit
`loop` | Vertical loop | glazed crossover, seated piers and inlaid scale | shared mesh | fixed, marble dynamics | complete, return and loss | reviewed | reviewed | acrylic, turns | accepted | removed protruding ticks and detached pier
`halfpipe` | Half-pipe | paired elliptical walls | shared mesh | fixed | return, centre rest | reviewed | reviewed | guides, swing / rest | accepted | joined piers and unfolded rims
`tube` | Transparent drop tube | clear bore, machined rings, curved scale | shared mesh | fixed, falling marble | pass and obstruction | reviewed | reviewed | acrylic, turns | accepted | resolved floating rails and overlapping graduations
`switchtrack` | Track switch | drilled panels, trunnions and two dials | shared mesh | hinged deck and geared needles | first and alternate exits | reviewed | reviewed | junction, turns | accepted | no raised axle, no instantaneous pointer flip
`flap` | One-way flap | stop blocks, metal sleeve and inlaid leaf | shared mesh | hinged gate, constrained | opens one way | reviewed | reviewed | junction, turns | accepted | removed buried badge, restored stop
`pegboard` | Slalom pegboard | drilled acrylic, through studs, enamel washers | shared mesh | fixed, slalom descent | entry and true exit | reviewed | reviewed | junction, turns | accepted | resolved peg penetration and hidden fasteners
`stairs` | Marble staircase | inlaid treads, fitted rails, centred fasteners | shared mesh | fixed, stepped descent | last step | reviewed | reviewed | junction, turns | accepted | removed floating screws and raised lip
`cord` | Slack cord | fitted ferrules | shared mesh | flex + live ends | taut impulse | reviewed | reviewed | wire + seek | accepted | length fit and eye clearance
`pulley` | Pulley | Turned split rim, inlaid faces, flanged shaft | shared mesh | Differential payout, continuous tangent route | Slack, taut, gate and can lift | reviewed | reviewed | hoist, wire, curtain, variants | accepted | Guide the rope over the rim and clear the load
`drum` | Winding drum | Recessed split spool and bearing | shared mesh | continuous helix and crimp | prewind, governor and stops | reviewed | reviewed | winch, payout, seek | accepted | retains reserve on barrel
`tackle` | Block and tackle | Return wheel, clevis, shank and tie | shared mesh | both wheels, swivel and three legs | tension on common tangent | reviewed | reviewed | reeving, load travel, seven weight anchors | accepted | corrected self-contact and buried moving block
`basket` | Hanging basket | Banded slats, fitted straps and central ferrule | shared mesh | Free carrier, tilt and moving cargo | Lower, catch and lift | reviewed | reviewed | hoist, wire, variants | accepted | Thicker floor and resolved contact on both faces
`spring` | Compression spring | Fitted plunger and divided tread | shared mesh | seven live turns | preload and stops | reviewed | reviewed | launch, compression | accepted | loaded tread + guided lower stop
`measure` | Retracting tape measure | Slotted case, riveted tab, graduated blade | shared mesh | retraction and tape crop | drive and tab stop | reviewed | reviewed | return, tow, obstruction | accepted | 5 mm ticks, supported ribbon, cord and weight clearance
`trampoline` | Trampoline | Bent rail, legs and inlaid star | shared mesh | 24 stretch ties and mat | compression and rebound | reviewed | reviewed | drop, rim, High Wire | accepted | separate moving mat and fixed rim
`springscale` | Spring scale | Graduated face, open hanging eye, bored sleeve and clevis | shared mesh | sliding hook and pivot needle | load and tare | reviewed | reviewed | force limits, return and pin clearance | accepted | zeroed hook, 270° sweep, overload marks and damped reading
`doorstop` | Twanging doorstop | Swivel, wound spring and rounded cap | shared mesh | flex and ring-down | off-centre twang | reviewed | reviewed | strike, hinge, flexion | accepted | cap and collar share a seam
`egg` | Egg | Analytic tapered shell with flush speckles | shared mesh | free roll | roll cue | reviewed | reviewed | taper and fall | accepted | broad, elongated and speckled
`rollingpin` | Rolling pin | bevelled barrel and grips | shared mesh | roll | rolling contacts | reviewed | reviewed | shaft, rings and strike | accepted | shoulders match rolling lips
`ladle` | Soup ladle | Rolled bowl, pinned grip and stand | shared mesh | hinged bowl | catch, transfer and resonance | reviewed | reviewed | swing and strike | accepted | bored pivot and supporting foot
`lid` | Saucepan lid | Spun crown, vent and rolled skirt | shared mesh | wobble | rim strike | reviewed | reviewed | edge and flat | accepted | hollow dome and button
`toaster` | Pop-up toaster | Enamel shell, lined slot and side badge | shared mesh | guided carriage and thumb lever | captive spring and pop | reviewed | reviewed | loaded and free cycle | accepted | clear travel and fit
`toast` | Slice of toast | Rounded loaf, crust and dimpled crumb | shared mesh | free flight | launch and tumble | reviewed | reviewed | thin and thick cuts | accepted | light and dark toast
`whisk` | Wire whisk | Nested wire loops, ferrule and post | shared mesh | guided spindle | twist, coast and strike | reviewed | reviewed | mixer, breakfast | accepted | clear bends, speed-driven sound
`spinner` | Salad spinner | Pierced basket, paired bands and fins | shared mesh | vertical bearing | pull, load and coast | reviewed | reviewed | mixer, breakfast | accepted | no lost loads in fast trials
`ice` | Ice cube | Rounded skin with cavities or inlaid crystals | shared mesh | free slide and tumble | slide and impact | reviewed | reviewed | mixer, curtain | accepted | two dielectric surfaces, seated corners
`mug` | Ceramic mug | Glazed ceramic, shaped foot and ear | shared mesh | free vessel | contents and resonance | reviewed | reviewed | catch and handle | accepted | joint roots and decoration
`spur` | Spur gear | Cut involute rims and spokes | shared mesh | parallel shafts | signed ratio and bearings | reviewed | reviewed | mesh gap, phase and mute | accepted | engaged and withdrawn
`bevel` | Bevel gear | Conical toothed wheels | shared mesh | perpendicular shafts | corner drive and bearings | reviewed | reviewed | flank gap, normals, ratio | accepted | bridge clears Geneva wheel
`rack` | Rack and pinion | Pinion and toothed slide | shared mesh | pinned travel and shaft | two stops, bearing, impact | reviewed | reviewed | phase and framing under load | accepted | both directions and limits
`cam` | Cam and follower | Eccentric with satin track, roller, square return and guide | shared mesh | Marked wheel, lift, separation and return | Compressive contact, impacts, held load and sound | reviewed | reviewed | rotary, guide travel, minimum idle, loaded stroke, framing | accepted | Cleared the guide and removed false contact under yaw
`ratchet` | Ratchet and pawl | Pierced rim, contoured teeth and steel click | shared mesh | wheel, carrier and toe | one-way stop, raised pawl and clicks | reviewed | reviewed | 10–36 flanks, lock, reverse and seek | accepted | toe follows the tooth even between sparse samples
`geneva` | Geneva drive | Reamed slots, captive bush and glazed magazine | shared mesh | step, dwell and pin withdrawal | both directions, index and drop | reviewed | reviewed | 4–6 slots, phase, pockets and cup | accepted | earlier takes retain recorded contact drift
`flywheel` | Flywheel | Integral swept spokes, timing stripe, machined rim | shared mesh | Hand starts, driven and coasting | Shaft momentum, rim and spoke impacts, bearing | reviewed | reviewed | rotary, through holes, speed, drop, replay | accepted | Restored full ±210 rpm and open collision windows
`crank` | Crank slider | Balanced disk, bored link, stepped pins and sliding shoe | shared mesh | Full stroke in both directions | Driven wrist and external moving stock, sound | reviewed | reviewed | rotary, yaw, dead points, framing, replay | accepted | Earlier drifting takes fit the link to their stored wrist positions
`escapement` | Anchor escapement | Pinned rim, paired locking arcs and turned bob | shared mesh | anchor swing and opposing locks | half tooth per tick | reviewed | reviewed | pallet clearance and beat timing | accepted | 71–940 mm pendulums, steel and brass
`clockmotor` | Wind-up motor | Twin open key, enamel dial | shared mesh | axle and reserve hand | governor, bearing and stop | reviewed | reviewed | wind ±1, idle and seek | accepted | shaft fitted to both faces
`fan` | Desk fan | Rolled paddle edges and open wire cage | shared mesh | axle and four pitched blades | battery, jet, coast and strikes | reviewed | reviewed | swept envelope and 6 mm bead | accepted | Separated motor and wires. Fast rebounds need dense poses
`sailcart` | Sail cart | Furled or bowed sail, stud, turned tread | shared mesh | deck and both axles | wind, tow and drop | reviewed | reviewed | cloth, tyre, journal, latch | accepted | rounded lip carries the tow line
`windsock` | Windsock | Lined taper, hems, pivot and fork | shared mesh | lift, swing and fall | fan, pulse and gravity | reviewed | reviewed | fork sweep and through-mouth catch | accepted | Cleared mast and seated both bearings
`whistle` | Reed whistle | Drilled bore and cantilever reed | shared mesh | bending tongue | breath threshold and pitch | reviewed | reviewed | topology, length, signal, seek | accepted | clear bell and clamped heel
`balloon` | Balloon | Turned latex, tied neck and rolled mouth | shared mesh | free or tethered rotation | gas density, buoyancy and wind | reviewed | reviewed | volume, eye, drift and camera | accepted | cinch, string and anchor aligned
`pingpong` | Ping-pong ball | Inlaid three-dot stamp and equatorial join | shared mesh | free roll, spin and rebound | air, launch, guide and strike | reviewed | reviewed | inertia, seats, speed and bounce | accepted | hollow mass scaling and guide triggers
`parachute` | Parachute | Scalloped annulus, stayed eye and inlaid parcel | shared mesh | whole rig falls and tips | release, vent, drag and strike | reviewed | reviewed | vent passage, ropes, latch and shelf | accepted | open vents pass the ball
`shutter` | Louvred shutter | Inlaid louvres and brass pins | shared mesh | four independent hinges | spring and wind deflection | reviewed | reviewed | sweep and single obstruction | accepted | jet follows the blade in its path
`vane` | Weather vane | Cut feather, arrow, compass inlays | shared mesh | yaw and runoff | wind shift with bearing drag | reviewed | reviewed | light pointer and low stem | accepted | Fitted sign posts and stopped drag reversals
`glider` | Paper glider | Closed striped wing folds and tapered keel | shared mesh | six-axis flight and skid | launch, drag, trim, chime | reviewed | reviewed | wing, trip, flight and camera | accepted | skin and landing now share the keel
`gong` | Suspended gong | Turned boss and pierced eyelets, wrapped slings and bridge | shared mesh | Seated swinging disc | Bore, boss and rim strikes | reviewed | reviewed | Pendulum, pin and contact | accepted | Pierced eyes and seated fork, silent frame
`snare` | Snare drum | Fitted hoop, tension rods, lugs, rebound sleeve and eleven snares | shared mesh | Guided level head and rebound | Contact taps with tension and mass | reviewed | reviewed | Drops, seated head and stacked load | accepted | 60 to 2200 N/m, off-centre strike and lower stop
`triangle` | Triangle | Continuous bent rod, rolled tips, open gap and red loop | shared mesh | Swing around the overhead pin | Rod contact | reviewed | reviewed | Gap, peg and pendulum | accepted | Lower-bar return and full peg alignment
`castanets` | Castanets | Matched hollow turned shells, brass bands and sprung knuckle | shared mesh | Pivoted upper shell against a fixed lip | Return torque and clap | reviewed | reviewed | Shell clearance, drop and stop | accepted | The upper and lower rims meet on the stop plane
`tambourine` | Tambourine | Open bentwood frame, pins and paired dished brass | shared mesh | Free frame and twenty sliding discs | Gravity, stop and lip contacts | reviewed | reviewed | Seek, spacing, rim strike and stacked load | accepted | Brass instances, independent pin travel at 1 and 13 mm
`cymbal` | Cymbal | Turned cup, integral grooves, screw, felt and pedestal | shared mesh | Rocking plate and bearing | Contact notes and adjustable return | reviewed | reviewed | Centre and rim drops | accepted | No rim pass-through or return notes
`kalimba` | Kalimba | Hollow soundboard, bound aperture and five individually capped tines | shared mesh | Five pinned steel levers | Note on rebound | reviewed | reviewed | Clearance and five independent strikes | accepted | Bridge, pin and vent scale independently
`musicbox` | Music box | Seven tooth comb, pinned brass drum and winding bow | shared mesh | Recorded axle and start button, loaded and ringing teeth | Prewind, press, governor and chords | reviewed | reviewed | Pin motion, latch, clock and chords | accepted | Tooth deflection follows recorded barrel phase
`maraca` | Maraca | Sealed maple grip, ferrule and continuously painted shell | shared mesh | Free roll and tumble | Seed strikes inside the gourd | reviewed | reviewed | Fall, grip strike and ledge | accepted | Seated knob, tangent neck and flush inlay
`singingbowl` | Singing bowl | Chased wall, rolled lip, radiused well and cushion | shared mesh | Fixed shell, moving striker | Bowl contact and pitch | reviewed | reviewed | Deep and shallow rolls | accepted | Curved floor, cushion clears foot
`tank` | Header tank | Metered reservoir with a glass shell and a bent discharge pipe | shared mesh | Recorded level, jet, splashes and overflow | Head-dependent flow, storage and spill | reviewed | reviewed | Fill, empty and two tanks | accepted | Freeboard, glass and pool have separate closed surfaces
`stopcock` | Stopcock | Flared metal intake bowl, shutter and spindle | shared mesh | Fixed opening, pool level and metered jet | Proportional valve, closed, full and overflow | reviewed | reviewed | Shutoff, open and routing | accepted | Quarter-turn clearance, lathed collision shell and real strainer
`gutter` | Rain gutter | Inclined lined channel with supported rails | shared mesh | Feeding jet, advancing sheet and lip overflow | Off-axis flow, travel time and loss | reviewed | reviewed | Lateral offsets, drag and slope | accepted | Flush inlays and pitched supports, sealed water surface
`waterwheel` | Water wheel | Bored carrier and fitted paddles over a collecting tray | shared mesh | Recorded axle and reconstructed runoff, spray and pool | Signed flow, drag and crank attachment | reviewed | reviewed | Turning, reversed, stopped, two jets | accepted | Separate bearing, rim and spillway
`cork` | Floating cork | Turned cork plug with flush enamel rings | shared mesh | Free body, lift, drift and load | Buoyancy, displacement and top anchor | reviewed | reviewed | Floating, sinking and lifting a beam | accepted | Flush bands, turned edge and deflected jet
`siphon` | Siphon | Bored glass elbows, bronze ferrules and spindle | shared mesh | Integrated bubble travel and trailing air | Head, intake, bore and prime | reviewed | reviewed | Weld, clearance, uptake, signal and air break | accepted | Fluid detail follows sampled discharge
`sponge` | Sponge | Inset cells, rounded backing and continuous grain | shared mesh | Capillary wetting from live feeds and runoff | Porosity, initial soak and full signal | reviewed | reviewed | Foam normals, seams, timed jets, rolling ball and seek | accepted | Initial dampness rises from the backing
`wateringcan` | Watering can | Enamel shell, glass sights and bent feed | shared mesh | Tipping handle, level and jet | Valve, pressure, pull eye and pour | reviewed | reviewed | Level, grip stop, paired feet, Share | accepted | Fixed nozzle, fitted contact shoulders
`drain` | Drain grate | Slotted brass grate, flush screws and rebated pan | shared mesh | Pool, spill and drawdown below the bars | Flow limit and removal | reviewed | reviewed | Calibrated fill, blocked, overflowing and loaded | accepted | Falling feed gathers in the nearest free slot
`screw` | Archimedes screw | Glass sleeve, closed winding and bored outlet | shared mesh | Shaft and three-turn water lift | Prewind, load, pickup and discharge | reviewed | reviewed | Charge, clearance, legacy seat and seek | accepted | Recorded axle retained, see batch 36
`locomotive` | Toy locomotive | bearings and trim | shared mesh | 3 tracks | finite wind + roll | reviewed | reviewed | train + film | accepted | tyre clearance
`railway` | Snap railway | swept rail stock | shared mesh | fixed | snap + flange | reviewed | reviewed | gauge + arc | accepted | seams at snap ends
`top` | Spinning top | turned profile and seated inlays | shared mesh | spin and tip | spin cue, contact height | reviewed | reviewed | rim clearance, spin, shelf presets | accepted | old takes retain recorded contact drift
`horse` | Rocking horse | dowelled shoulders, saddle, bridle | shared mesh | rolling arc | rock and rein | reviewed | reviewed | sweep, bridle, limits | accepted | named bit for new mounts
`yoyo` | Yo-yo | recessed star, bevel, winding groove | shared mesh | spindle, flexible line | return, bell strike | reviewed | reviewed | seeks, groove and lip, contacts | accepted | signed twist from stored rotation
`penguin` | Self-righting penguin | curved inlays | shared mesh | 1 track | rock | reviewed | reviewed | toy + mesh | accepted | bib follows stock
`jackbox` | Jack-in-the-box | fork and costume | shared mesh | 4 tracks + coil | release | reviewed | reviewed | toy + mesh | accepted | bow clears deck
`cradle` | Newton’s cradle | turned feet and swivelling eyes | shared mesh | five pendulums | transfer and impacts | reviewed | reviewed | axis, post clearance, draws | accepted | bored collars clear the rail
`duck` | Pull-along duck | hanger and bushings | shared mesh | 3 tracks | eccentric axle + waddle | reviewed | reviewed | toy + film | accepted | 0 to 5.5 mm offset
`ladder` | Jacob’s ladder | pulley routing | shared mesh | 6 tracks | each flip | reviewed | reviewed | toy + mesh | accepted | short base fixed
`magnet` | Bar magnet | rolled enamel and steel with flush pole shoes and suspension socket | shared mesh | free six-axis body, cork and cable mounts | paired poles, steel attraction and recorded impact | reviewed | reviewed | catalog-magnetic, power, curtain | accepted | fixed mirrored lettering, proud collar, drift and steel penetration
`reed` | Reed switch | sealed glass tube, ferrules and spring tongues | shared mesh | paired leaves on recorded closure | threshold, hysteresis and holding current | reviewed | reviewed | catalog-magnetic, power | accepted | fixed pin gaps and contact seating
`battery` | Battery pack | Polarity printed into cell wrappers, pivoted rocker | shared mesh | Six charge segments | Voltage, enable and finite energy | reviewed | reviewed | Polarity, sleeve area, parallel circuits, discharge | accepted | Gauge and contacts inset in stock
`lead` | Flexible lead | Stackable plugs, boots and insulation | shared mesh | Fitted cable and current tracer | Direction, reach and stacking | reviewed | reviewed | Length, routing, post fit, reverse seeks | accepted | Wiring follows authored layout, no cable collision solver
`pad` | Pressure pad | Inlaid tread, sprung guides and four stops | shared mesh | 9.5 mm guided stroke | Load, hysteresis, click and lamp | reviewed | reviewed | Travel and trip sweeps, rebound, signal, Share | accepted | Prior takes retain their original overtravel
`lamp` | Lamp | Hollow glass, brass crimp, thread and stem | shared mesh | Nine-turn filament and practical light | Resistive load, brightness and cutoff | reviewed | reviewed | Wall thickness, gain, light timing and dual-worker seeks | accepted | Dim, lit and spent states share one winding
`coil` | Electromagnet | copper helix, radiused supports and machined core | shared mesh | signed pole colours and current indicator | stored charge, polarity and field strength | reviewed | reviewed | catalog-magnetic, power | accepted | fixed winding tails, supports and reverse polarity
`motor` | Geared motor | enamel standard, ventilated housing, indexed crank and swivel | shared mesh | recorded rotor, live pilot and coupled journals | polarity, back EMF, brake, gearing and hoist | reviewed | reviewed | catalog-actuators, power, curtain | accepted | fixed shaft reversal, crank trim and wire interference
`solenoid` | Solenoid | wound spool, steel plunger and recessed rubber nose | shared mesh | guided stroke, extending return spring and live pilot | current, mechanical stops, pushing and towing | reviewed | reviewed | catalog-actuators, power | accepted | fixed overshoot, load penetration and missing return spring
`buzzer` | Buzzer | perforated brass grille and enamel case | shared mesh | suspended diaphragm and live pilot | voltage threshold, switch edges and authored pitch | reviewed | reviewed | catalog-actuators, power | accepted | fixed protruding slats, unsupported disk and phase
`lift` | Counterweighted lift | ruled rails, sleeved counterweight, pierced pulley and cable sockets | shared mesh | guided tray, returning mass, turning wheel and slack line | load reversal, braking, rope tension and end stops | reviewed | reviewed | catalog-cableway, curtain | accepted | corrected detached eyes, stretch, overrun and landing penetration
`drawbridge` | Drawbridge | planked span, D-shaped barrel, flush straps, landing pads and ball stud | shared mesh | pinned leaf, optional pulley lift and hard stop | gravity, hinge brake, spring, tip load and landing | reviewed | reviewed | catalog-crossings, curtain | accepted | corrected hinge wander, raised fasteners and missed strikes
`trapdoor` | Trapdoor | two-sided enamel inlay, roller catches and bolted piers | shared mesh | hinged panel and sliding pins driven by recorded travel | rated latch, leverage, rebound and opening cue | reviewed | reviewed | catalog-crossings, curtain | accepted | corrected overhanging trim, false releases and tunnelling
`trolley` | Zip-line trolley | inlaid gondola, paired sheaves, machined terminals and station buffers | shared mesh | recorded carriage and rolling grooves | gravity, load release, damping and arrival | reviewed | reviewed | catalog-cableway, curtain | accepted | corrected wire contact, cheek gaps, missed loads and timing
`stage` | Revolving stage | Flush inlay, turned bearing and brass rim | shared mesh | Governed spindle, moving mount and loaded deck | Signed speed, measured winding and friction | reviewed | reviewed | Tipping, slip, rigid support, legacy fitting and tow | accepted | Seated loads, wrap at both edges and hold the slack loop in frame
`curtains` | Theatre curtains | Pleated velvet, runners, hem and pelmet | shared mesh | Two slides, gathered panels and braid | Current, reversal, brake, tow and marble strikes | reviewed | reviewed | Runner travel, hem, sill, film, sound and opening | accepted | Conserve cloth length and resolve contact on either face
`clapper` | Clapperboard | Inlaid slate and rails, round heel and brass grip | shared mesh | Pinned strike, spring, cable and opposing load | Incoming clap and real obstruction | reviewed | reviewed | Raise, jam, joint, line, shutter and cue | accepted | Seated spindle and swivel, corrected false clap and cable path
`sign` | Split-flap sign | Double-sided type, seven axles and bearing stiles | shared mesh | Sequential rotating cards and electrical drive | Per-card arrival, cutoff and completed word | reviewed | reviewed | Alphabet, seams, current, reversals, stops, camera and both mixes | accepted | Cleared wires and hinges, timed the click to the stop and retained older takes
`spotlight` | Steerable spotlight | Offset yoke, trunnions, louvres and stepped glass | shared mesh | Recorded reflector and spot cone | Aim, power, throw and light cue | reviewed | reviewed | Tilt, beam, seeks, current and shadows | accepted | Moved the stand out of the head and matched visible light to the circuit
`disco` | Mirrored disco ball | Tapered mirror tiles, turned caps, index and bearing | shared mesh | Contact-driven spin on a vertical axle | Hand wind, viscous drag and travel cue | reviewed | reviewed | Coast, impact, grout, seams and cap clearance | accepted | Separated caps from supports and removed extra damping

## Review log

### Shared mesh transport and first toys

The 3dfc827 compiler uses the actual workshop construction and animation
functions. Rigid poses retain recorded shutter motion. Flexible details use
the centre of each exposure. See [the format](FORMAT.md) for cache limits.
Generate a workshop recording with `node scripts/catalog-export.mjs toy output/catalog/toy.rgtake`.
Use a fresh destination. Supplying an .rgfilm output instead runs the workshop
Director and stereo exporter for a covered example. For a local review run
`node scripts/catalog-review.mjs INPUT DIRECTORY VIEWS.json 768`. Each view
is either a time in seconds for a directed movie or an object containing
time, eye, target, fov and optional array of visible part IDs named only.

Local evidence under `output/catalog` includes the 24 workshop views in
`before` and `after1`, mixed-angle 111-frame Rust review in `one-native-1`,
42 Cycles frames in `one-blender-1` and separate before renders. The review
film isolates three parts from the original recording while preserving their
tracks. The workshop views also show their interactions with the train and
cords. The 24-frame `extreme2` poses are a deliberate joint sweep, independent
of the physics tests. See `short-before` and `short-after` for the shortest
ladder. The full original recording remains a separate milestone.

### 2. Snap railway and locomotive

The head and web follow the signed guide on each lane. Only the snap ends
have seams. The cab, piping, headlight and axle fasteners now have seats.
Narrowed the chassis to clear the tyres, added journal blocks, rear windows
and a towing eye. The physical guide, motor, drive and cue timing remain
simulation-owned. See `tests/catalog-toys.test.ts` and `src/props/toy.test.ts`.

Compared `rail-before` to `rail-after` and `two-before` to `two-1`. Inspected
111 frames on each of workshop, OptiX and Cycles, including three-quarter,
front, side, rear, joints and overhead. `bend-1` covers 24 more frames each
with a 244 rpm ivory engine, walnut ties and opposing 90 degree curves.
The cut-down review film omits the duck and box. Use the complete take for
those contacts.

### 3. Pull-along duck and slack cord

The bearings meet both axles at their actual eccentric offsets. The wheel
fasteners follow the spindle and clear the rim decoration. Each ferrule now
points along its own end of the line. The sampled curve fits the paid length
or the actual stretched span and spreads over the bench if necessary.
The train buffer and lid have relieved pockets for their original pull eyes.
This is a deterministic visual reconstruction from the two recorded ends.
The unilateral constraint models tension. It does not record rope collisions
with arbitrary intervening objects.

Inspected `duck-before` and `duck-after1`, 111 views each for the workshop
and both workers in `three-1` and 24 variant views each in `waddle-1`.
The wide loose cord, maximum offset red duck, zero offset ivory duck and
both live connections are covered. Additional 29-frame contact probes in
`junctions1` and `junctions2` cover the two fittings, lid flip and catch-up
including views otherwise obscured by the engine. Verified curve length
at all 277 recorded poses. Tests cover clearances against painted triangles
and repeated seeks on both pose rates. The new simulation has 18 signals
and 21 impacts. The original and the film exported from its poses retain
18 signals and 20 impacts.

### Integration milestone — Midnight in the Toy Shop

The unchanged recording named above opened in the checkout build of Desktop.
Film information reported 11 parts, 17 moving tracks, 18 signals and 20
impacts at 60 Hz. A clean local profile and its saved queue both worked.
Desktop rendered the entire 4.600 s take in Production at 1080p60. Inspected
all 276 frames. All 4,692 pose comparisons against the workshop agreed within
1.2e-12 pixels. The take stores no camera or audio. The reconstructed two-cut
Director edit is silent. The local `Midnight - Original with sound.mp4`
adds the workshop mix without re-encoding the video. A second four-cut Rust
detail film in `midnight-close` keeps the same original poses and events.

The new workshop export, `Midnight - Director.rgfilm`, has the same design
with a new 240 Hz solve, 18 signals, 21 impacts, two shots and stereo sound.
Reviewed all 138 frames of `midnight-director/film.mp4` from Cycles at
1280 × 720, 30 fps. The edit cuts on frame 78. All 2,346 pose comparisons
were within 0.00063 pixels of the workshop, 138 frame receipts passed,
and the decoded mix correlated at 0.99907 with zero sample offset. Listened
to the result and rechecked the original file hash.

The regular Desktop workflow suite passed all 29 offline tests. The
additional ignored native-window test crashed in thread-local teardown on
this Windows machine in a combined run. The same test passed in isolation.
The Desktop interaction and render above were checked separately. No installed copy or release was changed.

### 4. Spinning top, rocking horse, yo-yo and Newton’s cradle

Seated the top decoration and fixed floor and bench contact in the simulation.
The polished point and rim could sink several millimetres. Existing recordings
keep their measured poses. Joined the horse’s shoulders, bit, saddle and feet.
Added an external bridle anchor. Fitted the yo-yo winding to its groove and
around the bevel even when knocked sideways. Corrected the cradle pivots,
ferrules and clearance for the largest balls. Restored the displayed maximum
size where rounding down had made it impossible to reload.

Reviewed workshop, OptiX and Cycles in 64 isolated views (`singles`), 60
frames apiece for `steady`, `study-horse`, `study-yoyo` and `study-cradle`,
32 point details, 40 tall and flat limit frames, 24 rein pulls and 48
interaction frames (`consequence`). The latter includes a bell strike,
marbles and a falling domino. See `tests/catalog-playroom.test.ts`
and the reusable round-trip and seek checks in `tests/catalog-check.ts`.
Local comparisons include `top`, `top-bands`, `horse`, `yoyo`, `yoyo-groove`
and `cradle` before and after.

### 5. Ramps, thread spool, coin and rolling pin

All ramp profiles use the workshop sweep, including mirrored switchbacks.
The minimum film vocabulary is separate from the current worker geometry,
so the original v1 films remain valid. Broad and steep supports no longer
poke through the track. On shallow runs the original collider layout retains
Kitchen Orchestra's precise chord times. The editor checks full axle span
when fitting a pin, spool or coin and when changing an occupied ramp.
Recessed relief fits even on a 1 mm coin. The spool has a helical surface,
turned lips, a through bore and paper labels. The barrel inlays are flush.
See `tests/catalog-roll.test.ts`.

Inspected 128 isolated views (`stock5`, `bends5`), 60 five-lane views,
150 continuous rolling views, a 60-frame overhead pass and 12 close-ups
of the grips on each of workshop, OptiX and Cycles. Rechecked 16 coin and
spool macros and 40 corrected lane views with both material paths. Local
comparisons cover the ramp, switchback, spool, bore, pin, coin and satin.
The new coating path resolves satin separately from polished steel. The
workers model predominantly metallic finishes as conductors.

### 6. Marbles, dominoes, supports and weights

Updated four original adapters while retaining the v1 archive vocabulary.
A solid, closed three-colour glass ribbon replaces a view-dependent stripe.
Dimples and the divider are set into both faces with the same pip order.
Cut faces inherit the bevel's grain. The rebound shoes and shelf fittings
sit inside the contact envelope. The weight's turned rings meet flush.
Mass follows the main barrel, shoulder and handle. The rounded foot stays
silent under static load on a bell at 120, 240 and 480 Hz. Predictive contact
on sub-20 mm marbles cut the peak overlap during the 240 Hz shoulder test
from 2.53 mm to 0.28 mm or less. See `tests/catalog-classics.test.ts`.

Inspected 128 isolated workshop views and matched OptiX and Cycles frames
(`stock6`, `more6`). Followed the glass marble through all eight tiles (64
frames), the light counterweight toppling (32), and a steel weight tumbling
off a shelf (48). Rechecked 36 frames of three small marbles landing on
the shoulder and knob in all three views. Local comparisons cover marble,
domino, support, rebound shoes, rings, weight and first contact.

### 7. Levers, pendulums, bells and tuned bars

Machined the lever's two cheeks to match their physical hulls, opened the
space under the board, fitted the hinge eye and gave the pendulum a moving
sleeve clear of its beam. A bell now stands on a circular foot and the
editor seats it on a flat end. The contact surface follows the turned lip
and dome. Two glancing strikes fell within 0.02 mm of the visible shell.
A tuned bar has flush fasteners, layered pads and a banded soundbox. The
audio check includes the attack to avoid matching later cycles of a note.
See `tests/catalog-strike.test.ts` and the editor's drop tests.

Compared workshop, OptiX and Cycles frames of eight isolated parts (80),
extreme sizes and pivots (64), the two 175° swings (72), lever launches (72),
the open space between its feet (16), notes (48), top button (36), shell
(36) and hammer strikes (72). Local evidence uses `stock7`, `limits7`,
`swing7`, `move7`, `gap7`, `notes7`, `button7`, `cap7` and `ring7`.
The gallery includes before and after comparisons for all four kinds.

Inspected full Director runs of Breakfast Bell (150 frames) and Across the
Room (648), plus a three-bar and two-bell performance. After the final lip
adjustment the fresh 240 Hz exports strike at 2.316667 and 25.000000 s.
Refreshed both bundled films and hashes with the workshop exporter. Replayed
the original v1 files through each strike in both workers (7 and 9 frames)
without changing their keys, mix or edit. Original copies are in `legacy7`.

Checked all 120 Cycles frames of the refreshed Breakfast Bell and 72 of
the new multi-strike mix. Measured zero offset at the attack and in the
exported mix on both workers. The suite passed all 381 tests.

### 8. Roller, pencil, eraser and hardback book

Turned the drum and its bands as one surface with inlaid end marks. The
pencil now has a tapered contact hull at the point, six printed faces and
a crimped ferrule. The previous barrel pierced the brass and eraser. A
round ferrule trial prevented release in The Great Pencil Escape. The
six-sided version preserves edge contact. Print stays on the sleeve
even for the widest eraser. The atlas has flush diagrams, real page
edges and a separately colliding cover. A small bead used to float
over the ledge. It now lands 48.6 mm below the page, while its neighbour
stays on the paper. Tested equal trim settings against the unmodified
examples. The pencil trips the lid at 1.875 s, and The Curtain Call
retains its 11.375 s ending. See `tests/catalog-stationery.test.ts`.

Compared 80 studio views and 56 extremes (`stock8`, `limits8`), a pencil
roll, the public Rolling Chime (48 frames each), then 32 book details,
24 edge drops and a fresh 48-frame tumble with the final page boundary
(`bound8`, `edge8-ledger`, `fall8`). Reviewed workshop, OptiX and Cycles
in each case. Local comparisons include the initial faults and the failed
round collar trial. The full stereo Rolling Chime run (90 frames) strikes
at 242/240 s with zero decoded offset. The updated Across the Room Cycles
run (324 frames) also passed the full visual, projection and mix checks.
392 tests passed, including dense film versus portable preview coverage.

### 9. Clothespin, hinged pencil case and folding ruler

Separated the two spring legs from the timber at full travel and seated
the rubber shoe. The coil winds with the measured hinge angle. The
arm and brass straps retain one mass distribution. Splitting the arm
into separate blocks changed the coin's rebound and trapped the pencil.
Checked the spring diameter with the original machine, a rotated copy
and both the missing-coin and missing-brake controls. The jaw opens at
0.7125 s. The pencil trips the lid at 1.875 s without changing the design.

The lock now turns in a fitted plate. Alternating hinge knuckles support
the lid and its card no longer cuts through to the inside. Flush ruler
ticks stay on one face at every fold. Changing the fold in the editor
rebuilds the blade. With 85 mN·m friction the leaf used to creep 21°
and emit a false swing. The joint now balances gravity at rest. The
solver seats the three hinges at their limits before recording. Replayed
takes retain their original transforms. See `tests/catalog-desk.test.ts`.

Compared 390 frames per view across workshop, OptiX and Cycles, including
the isolated sets `stock9` and `limits9`, the three operating sequences
`clip9`, `chest9` and `rule9`, the threshold controls `hold9`, and the
final 72 Hz macro sweep `link9` and extreme fittings `ends9`. Local
comparisons cover the scale, lock, hinges, spring, pad, lid and drag.
All 399 tests and the build passed.
Inspected and listened to the complete 3.5 s Director films of The Great
Pencil Escape. Both workers reproduced the five tracks with a worst
projection error below 0.00055 px and a measured mix offset of 0 ms
(105 OptiX frames and 56 Cycles frames).

### 10. Stapler, retractable pen and roll of tape

Balanced the return springs. A long low stapler previously snapped without
a load at 0.091667 s. Its handle now stays up, the driver meets the anvil
squarely and the spring follows both seats. Raising the plinth too far
shortened the travel on a tall variant. Constructing the anvil from the
original closed angle preserves the 57° swing. The pen cartridge slides
through a bored collar and between stand posts into a socket. The point
and the press button share the original track. The tape's curved seal
replaces a flat tab that pierced the outer roll. The open bore and outer
rim use 48 convex sectors with four chords per sector. Corrected initial
overlaps in two local trials. With a clear start the old and new rolls
both strike the eraser. See `tests/catalog-office.test.ts`.

Compared isolated sets `stock10` and `limits10`, `press10`, `plunger10`
and `pulse10`, then `path10` (48), `core10` (24), `spring10` (72),
`shoe10` (60) and `push10` (36). Rechecked the final driver with
`stock10ready`, `limits10ready`, `press10ready`, `push10ready`, the prior
portable recording `legacy10` and `tall10`. Reframed obscured extremes
in `heel10` and `tall10x`. Reviewed workshop, OptiX and Cycles throughout.
Local comparisons show the original faults. The two stereo Director
studies `click-and-snap` and `roll-out` passed projection and audio
checks across 45 and 48 frames respectively, both with 0 ms offset.
All 407 tests and the build passed.

### 11. Tipping cup, squeeze bellows, rubber band and sliding bolt

Split the through shaft into trunnions, inlaid the graduation marks and
fitted the swing stops to the foot. The new leather folds share a boundary
and close to the moving press. The air model and brass nozzle use the same
throat. The band has two joined returns and stays on both studs, including
with the loose loop resting on a plinth. The bolt runs through bored guides
with space for the pull at either stop. See `tests/catalog-wish.test.ts`.

The old cup wall admitted 4.61 mm of the marble. Extra solver iterations
and predictive contact alone still left visible overlap. Resolving residual
marble penetration against the local faces after the impulse reduced this
to 0.04 mm, also on the heavily loaded bellows (previously 5.44 mm). This
applies to new simulations only. Stored motion, including any old contact
error, remains authoritative. The unchanged Make a Wish design still fires
all five signals, with cup and pump at 0.9125 s and confetti at 0.97083 s
in the workshop trial.

Inspected `stock11`, `limits11`, `tip11`, `pull11`, `loose11`, `press11`
and `jam11` in the workshop and both workers, with extra close-ups of
the studs, plinth, bushings, slide stops and compression in `pullside11`,
`looseside11`, `fulcrum11`, `drilled11`, `end11` and `pressing11`. Replayed
the earlier take in `past11`. Verified 120 frames with stereo sound over
`first-breath`, `pump-down` and `throw-the-bolt` at 24 fps with 0 ms offset.
All 417 tests and the build passed.

### 12. Pinwheel, flag and party blower

Fitted a sprung pole inside a bored sleeve, inlaid both sides of the flag,
and seated the striker on the folded pinwheel. The twelve wing halves
share their geometry with the contact hulls. Limited the aerodynamic
impulse on a light wheel. The 46 mm rotor previously lost a full turn at
60 Hz relative to the 240 Hz solve. Now the two recordings both cover
80.93773 radians. Lateral drift under an off-centre strike dropped from
0.482 mm to below 0.00001 mm and the loaded flag holds the ball within
0.04 mm. Older takes retain their original poses.

The blower now has an open inlet and a single coiling strip with printed
bands. The moving contact surface follows the outer winding. A fixed
cylinder let the paper pass through the dominoes. Even a moving cylinder
left a 0.42 mm overlap. Sampling the winding and predicting its approach
reduced this to 0.00171 mm in the 240 Hz solve. All five tiles tip at both
table orientations. A missed puff and reversed horn both leave them up.
See `tests/catalog-paper.test.ts`.

Inspected the workshop and both workers in `stock12`, `limits12`, `turn12`,
`track12spin`, `track12flip`, `edge12`, `mass12`, `ultra12`, `toot12`, `long12`,
`short12`, all three `stripe12` close-ups, `run12`, `off12`, `angle12`,
`back12`, `raise12`, `flash12`, `pole12` and `latch12`. Replaced two review
camera paths that dipped below the table. Comparisons include `horn-hit`,
`curl-edge`, `pinwheel` and `flag-load`. Screened and checked the stereo
films `paper-parade`, `chequered-flag` and `wind-and-paper` through all 180
frames with 0 ms measured audio offset. 430 tests and the build passed.

### 13. Candle and confetti cannon

Used the shared instancing and lighting streams from `1b0a3b9` and
`fc22169`. Replaced the protruding wax spiral with complementary helical
surfaces, seated the wick in a single dished top and attached a luminous
two-layer flame to the tip. It responds to the recorded puff direction.
The last smoke curl tapers and lifts away. A sky miss in OptiX used to
erase the transparent amber edge. Compare `flame13` and `sky-match13`.

Cut the stripes directly into the drum surface, seated the medallion and
bounded its radius at the shortest height. All 64 pieces remain visible
from the four loading rings through flight to their landing. The follower
rises 0.31 mm under the striker. At 240 Hz the first release trials showed
up to 4.11 mm of paper entering a marble, 1.96 mm at the pinwheel bead
and a slip passing through the narrow drum. The corrected paths clear all
three and the edges of the stepped work surface. A further 0.084 mm error
at the dense impact tick required a vertical stop on the striking plane.
The effect reads recorded poses and events. It does not feed paper forces
back to the solver. Earlier recordings retain their original poses.

Reviewed 600 views per implementation in `stock13`, `limits13`, `wish13`,
`air13`, `breath13`, `tap13`, `burst13`, `slim13` and `quiet13`. Reviewed
150 more per implementation in the five `release13*` studies including
60 Hz sampling around impact. The full workshop set can be selected with
`--set` after the width in `scripts/catalog-review.mjs`. Comparisons include
`candle`, `waxcap`, `stripe`, `confetti`, `badge`, `charge`, `p-drift`,
`p-launch` and `follower13` in the local catalog.

The 11-part Make a Wish run retains all 19 events including the five
mechanism signals. Screened both Director edits with sound, 120 frames
in `make-a-wish` and 80 in `wish-cycles`. Worst projection error was
0.000362 px. The mix in each measured 0 ms offset. 442 tests, the build,
56 native tests and both Chrome Share checks passed. See the celebration,
light and particle regressions in `tests`.

Also screened all 192 frames of `birthday-waltz`, a five-shot half-speed
close-up cut. It uses the same dense recording with a fresh camera-relative
stereo mix. Worst projection error was below 2e-12 px and audio offset
measured 0 ms.

### 14. Conical funnel, banked corner and half-pipe

Closed the collision and render meshes from the same material patches.
The spun metal rims stay outside the openings. The lane markings are flush
inlays, the stiles have bevels and the three piers share the cut edges of
the underside. The deep and shallow valleys now have nested elliptical
crowns. An inward normal offset used to fold the rails over themselves.
A small flat seat supports a stationary marble at the centre. The banked
start uses the surface normal including the drop. Original bank starts
are also recognised on edit.

Measured the deepest half-pipe penetration in the steep return study at
1.18 mm. Resolving residual contact before recording brought the five
moving studies within 0.04 mm. The independent triangle and edge checks
in `tests/catalog-solids.ts` also cover the three-guide course, a rotated
return and the dimension limits. Playback uses the recorded poses.

Matched the new Curtain Call outlet to its 90 mm bracket gap and increased
the height from 167 to 169 mm. The fresh solve loses the accidental clip
strike. Hatch and trolley fire about 29 ms earlier. The pad and every
subsequent signal retain their timing, including the 11.375 s candle.
Old takes and the event assertions are unchanged.

Screened 386 frames per implementation across `stock14`, `limits14`,
`clear14`, `bank14`, `flat14`, `valley14`, `deep14`, `drain14` and
`stop14`. Local comparisons include `bank`, `halfpipe`, `valley14`,
`mouth14`, `funnel`, `clip14` and `clipball14`. Reviewed Around the Bend
with stereo sound, 144 frames of the half-speed cut and 48 frames from
Director in Cycles. Worst projection difference was below 0.0002 px,
audio offset 0 ms. 454 tests, typecheck and production build passed.

### 15. Vertical loop, spiral chute and transparent drop tube

The running face, inlays, formed stock, two-sided guards and supporting
piers share welded edges with the collider. The approach rail stays in
order at maximum slope. A through-mast carries collars and radial spokes
that enter the wooden bed below the clear wall. Spiral seats allow for
the pitch. The tube has a true bore and radial normals through the nine
inlaid graduations. Placement includes the extra width of the end rings.
Both production workers use the acrylic material from 93d5a2b.

Tested 29 size and alignment choices at the handoff. Lengthening the
built-in tube from 130 to 160 mm keeps a solo blue or red marble on the
first route. Together, red rings the bell and blue takes the other exit.
The earlier bell strike exposed a camera cut that lost the junction.
Director now carries the fork across the edit, frames both riders and
tests alternate viewpoints against the glazed surfaces and bell shell.
Portrait, landscape and ultrawide regression tests pass. No stored take
was retimed. The switch itself is in the next batch.

Reviewed 828 frames in each implementation across stock15, limits15,
tube15, big15, loop15, held15, lost15, pair15, return15, turn15,
quarter15, packed15, first15 and index15. Coverage includes roll-back,
loss and completion, one and a quarter to five turns and a blocked lip.
Independent contact checks in `tests/catalog-acrylic.test.ts` stay within
0.042 mm. Comparisons include loop, feet15, spiral, helix15, tube,
gauges and change15. Reviewed all 144 frames of the 12-part study
Up and Over with 0 ms audio offset and subpixel agreement at both
tracked centres. 469 tests passed plus typecheck and production build.

### 16. Track switch, one-way flap, slalom pegboard and marble staircase

Recessed the nosings and screws, drilled the clear panels, seated the
washers and fixed the blade emblems on both sides. A full shaft through
the running surface gave way to two trunnions. Both dial hands now follow
the actual deck even during a partial changeover. The gate has a sleeve
on a fixed pin, stops in contact with the leaf and no reverse overtravel.
Checked 3 and 18 steps, 3 to 11 rows, yaw, wide and tall frames,
spring rates from 0.01 to 2, both exits, misses and blocked entries.

Measured recorded gaps independently in `tests/catalog-contact.ts`.
Previous 60 Hz samples showed up to 9.24 mm of sinking at the slow
switch and 2.35 mm at the short slalom. A separate direct drop found
1.04 mm at the brass hinge. Resolving residual contact against the
rotated deck, sleeve and fixed stock keeps these runs within 0.042 mm
at 240 Hz. Including the dial stud catches a glancing strike without
tripping the deck. Gate travel reaches 81.73 degrees. The hinge stays
within 0.0001 mm of the axle. Re-exporting the six gate and switch
runs after the stud and sleeve fixes preserved their tracks and hits.

Inspected stock16, limits16, stair16, miss16, pass16, block16, pegs16,
side16, short16, long16, fork16, fast16, slow16, route16 and six
drop studies, 976 frames per implementation. Additional close views
at 60 fps cover the dial, gate, barrel and stud. Before and after pairs
include stairs, tread16, pegboard, pin16, flap, gate16, pin-cap16,
switchtrack, axle16, pointer16, dip16, stud16 and angle16.

Reviewed the 15-part built-in The Impossible Turn through the last
frame on OptiX (240) and Cycles (128). Red rings the bell at 5.14167 s
and blue takes the other exit and plays the chime at 5.925 s. A separate
seven-shot cut follows both through the switch. Half-speed studies
peg-drop, seven-steps and one-way each run 96 frames. The first OptiX
peg-drop render stalled after 12 frames. Resume verified the cache and
completed the other 84. A fresh independent render of frames 10 through
14, including the stalled frame, matched each PNG byte for byte.
The stall did not recur. Desktop inspection agreed on 15 parts, 3 tracks,
14 impacts, 6 signals, 209 rolls and both notes for the 60 Hz take and
240 Hz film. Checked zero audio
delay and subpixel agreement in the finished films. 486 tests,
typecheck and production build passed.

### 17. Pulley and hanging basket

Replaced the projecting shaft tip, overlapping discs and disconnected
rope sections with a seated spindle, engraved faces and a continuous
line. The rope and constraint share the tangents of the pitch circle.
Balance the two lengths to turn the face and account for the response
of an off-centre eye. The high wire originally stretched 15.82 mm.
The gate test now peaks at 0.25 mm. Turning the line away from tilted
knobs adds up to 1.68 mm to the drawn path in the extreme skew test.
The return loop clears the separate falling load by 3.68 mm at 240 Hz.
Slack is reconstructed from attachments and payout, without a recorded
rope track or collision simulation against arbitrary scenery.

The basket now has individual slats, two fitted rails, flush screws,
ferruled handle and a solid floor. A marble and brass weight originally
cut through it by 5.48 and 6.63 mm and registered impacts on the table.
Checked the rotated support point of each cylinder and the marble against
the moving floor. Both now stay within 0.041 mm and hit only the basket.
High Wire still lowers, lifts, rebounds and twangs. The new tangent
route moved the finale of The Curtain Call forward by 0.267 s. Set that
machine's reserve to 34.15 mm to restore the 11.375 s cue with no spill.

Reviewed 612 frames per implementation across stock17, limits17, pull17,
slack17, skew17, hoist17, cargo17, catch17, side17 and drop17. Also
inspected 36 close views at 60 fps through the catch and upper travel
limit in touch17 and rim17. Matched camera and pose checks on the ten
runs stayed within 0.008 pixels. Before and after pairs include wheel17,
groove17, axle17, foot17, strap17, handle17, basket17, marblefloor17,
weightfloor17, haul17, slack17 and catch17. Desktop inspected the
recordings and films. Reviewed and listened to the four-shot Counterweight
study at half speed, 96 frames, zero mix offset. Full High Wire film
follows the spring batch. 495 tests, typecheck and production build passed.

### 18. Winding drum and block and tackle

The original winding was a set of disconnected rings. The power spring
could throw its weight over the spindle. Replaced the rings with a helix
running from a fitted crimp to the current tangent, with one pitch of
axial travel per turn. Limited line speed, accounted for the inertia of
the flanges and retained a reserve at full payout. In the loaded three-turn
trial the eye climbs 640 mm and stays below the shaft. Checked zero wind,
tilted load, both finishes, extreme dimensions, preview against full-rate
twist and deterministic backward seeks.

The travelling sheave had a single strap, open rope ends and no contact.
Cut separate rims and a groove, fitted an axle, twin cheeks and return pin.
Both turning faces, the two-to-one lift and the tension solve use the
common tangent. The angled test exposed a second crossing as the first
weight landed. Bent its loop away from the return. The lowest flange
clearance over 481 poses is 0.49 mm and total extension is below 0.36 mm.
A marble now hits the moving rim at 87.5 ms, rolls along the taut strand
and falls clear. Rim penetration peaks at 0.04 mm. The lower wheel
follows the recorded eye without adding a track. The line responds to
marbles on taut spans. Slack follows the recorded payout and eyes. It lacks arbitrary
collision response.

Reviewed 460 frames per implementation across stock18, reel18, bare18,
turns18, tackle18, sag18, low18, gate18 and tip18, then 144 dense-source
close views each in clip18, edge18 and rim18. All matched projections
within 0.006 pixels. Comparisons include drum, tackle, tackle-top, wound18,
swing-rim18, ball-return18 and clip18. Desktop inspected recordings and
films. Reviewed all 96 frames and sound of Three Turns at half speed,
zero measured mix delay. 504 tests, typecheck and production build passed.

### 19. Compression spring, trampoline and doorstop

Turned the plate to its exact upper and lower stops. Inlaid the tread,
rim, screws and foot. Spaced seven live turns at maximum compression.
A preload of 35% lifts the test weight clear before catching it at less
than 0.04 mm penetration. The mat now has 24 live ties clear of the legs
and a printed target, with an independent rounded rail. A heavy ball
used to sink 10.02 mm into the low mat. A second trial found another
1.95 mm at the rim. Both are now within 0.04 mm at the solver ticks.

A fitted swivel and cap replace the cut end, intersecting collar and
oversized short peg. Kept the centre of mass moving about the fixed
pin, preserved the free vibration and bounded the very light stiff case.
At full 1.16 rad deflection the pin stays within 0.0001 mm. The analytical
contact model uses the outer envelope of the winding and a spherical
tip. The shaft no longer passes through the striking marble.

Reviewed 492 images in each of the workshop, OptiX and Cycles across
stock19, narrow19, launch19, squash19, drop19, leap19, stub19, twang19
and touch19. Worst matched projection error was 0.00675 pixels. Reviewed
another 120 images per implementation at 120 fps around six contacts,
including the final rim and foot corrections. Comparisons include spring,
weight19, trampoline, rim19, bounce19, stitch19, doorstop, shortpeg19,
cap19, compression19, twang19, jump19, return19 and launch19.

Desktop inspected both formats. High Wire retains its four signals,
with the twang 12.5 ms earlier in the new solve. Director cuts at release,
holds the jump and now allows room for a spring's flying load. Reviewed
all of High Wire (81 OptiX and 54 Cycles frames), On the Rebound (162
frames at half speed) and Launch Pad (48 frames), with stereo playback
and zero measured delay. 514 tests, typecheck and production build passed.

### 20. Retracting tape measure and spring scale

Cut a lined outlet, cropped real graduations as the tape retracts, narrowed
the tab and raised the blade above the 30 mm block. The tab rests against
the block without a return signal. A governed 4 N return stays in its
yawed guide. An independent blade contact cut
peak marble penetration from 12.52 to 0.04 mm. Following the horizontal
speed of the tab keeps friction at the surface. The marble rolls 23 mm
in the first second, before the tab reaches it. The rounded contact has
removed a 0.6 mm gap at the rolled edge. Towing a tipping weight
now leaves room at both swivels. Checked the line between the two crimps
against the foot, shoulder, knob, tab and table through 481 poses.

The empty hook no longer creeps. A 100 g weight settles at 0.983 N.
Replaced the intersecting ring with a pinned clevis and moved the red
ticks to the high end. Tested sudden loading, full travel, the narrow
and wide dials and 3,000 N/m at low mass. Projecting each slider's
impulse onto its guide reduced peak line stretch in a coupled pull
from 1.51 to 0.116 mm. The reading settles to the calculated 0.8509 N.

Reviewed 472 frames each in the workshop, OptiX and Cycles. The five
additional impact, recoil and overload studies cover 196 workshop
views and 137 frames per worker. Compared measure, wide-tab20,
tape-back20, outlet20, blade20, block20, swivel20, tow20, knot20,
springscale, calibration20, hook20, cord-hook20, bail20, rolling20 and edge20. Desktop
inspected three recordings and three films. The Director now retains
the tape's case when it follows the tab and the scale. See direct20 and
look20. Reviewed all 192 frames and sound of Under Tension at quarter
speed, the 60-frame marble drop and the 32-frame Cycles Director pull.
Zero measured audio delay. 527 tests, typecheck and build passed.

### 21. Egg, saucepan lid and ceramic mug

The shell has a normalized girth, analytic normals and flush, seeded
speckles. Checked almost three million triangles over 180 combinations of
size and taper. No flipped faces. A short egg sank 0.84 mm into the board.
Supporting the rotating meridian reduced this to 0.036 mm. A tilted lid
now starts on the rolled rim, including when dropped onto a plinth.
The importer still accepts the precise earlier starting height. The
crown, vent and button form one closed shell. A glancing marble rolls
off the crown where it used to rest on an invisible disc.

Joined the handle and both roots into the mug wall. Painted the bands
and zigzag into the glaze, cut a recessed foot and rounded the inside
corner. Tested the complete footprint at the mouth, the moving egg
against the inside floor and a marble against the actual triangles at
240 Hz. Peak penetration went from 2.90 to 0.049 mm at the mug and
from 3.83 to 0.045 mm at the lid. Shortened the breakfast board and
moved its receiver 16 mm to match the changed roll. Confirmed all five
signals in order and all four Clockmaker catches. Removing the lid or
bread or weakening the spring prevents the egg catch.

Reviewed 432 final frames each in the workshop, OptiX and Cycles and
checked the projections of both workers. Local comparisons include egg,
spot21, speckle21, quail21, egg-bench21, lid, lid-bench21, rim-bench21,
vent21, roll21, mug, handle21, wide21, tall21 and drop21. Desktop
inspected two older recordings and three new films. Framed the
toppling row from the side and kept the receiver under the lens after
a catch. See relay21, cup-shot21 and ball-shot21. Reviewed the picture
and stereo mix throughout Tip and Tumble, Poached Egg and Off the Lid.
144 frames total with zero measured mix delay. 542 tests, typecheck
and build passed.

### 22. Pop-up toaster, slice of toast and ladle

An open, lined lever port runs through the enamel case. Its two springs
end in the moving plate and the base even on the return stroke. Inset
the scale, badge, browning bars and carrier hardware. Replaced raised
crumb dots with small irregular pits sharing the cut face's grain.
The two hulls follow the loaf shoulder, bevels and crown. The steel or
brass bowl has a continuous hollow skin drawn into its shank, a fitted
wood grip and a drilled eye on a short retained spindle. The hook no
longer crosses the mouth. The hinge stop accounts for the arc of a low
heel over the table. The ladle contact mesh uses the finished turning.

The spring can give under load. Correct residual tilt and penetration
against the case and the curved underside of the bowl after integration.
Across the 240 Hz launch, heavy, weak, captive and breakfast trials,
peak measured overlap at the slot went from 2.36 to 0.051 mm, at the
bowl from 3.89 to 0.077 mm and at the table from 6.78 to 0.066 mm.
A dropped marble came within 0.039 mm of the inside surface. Moving
the ladle stand 8 mm toward the lid restored the breakfast transfer.
Five signals in order through the catch at 142/240 s. No catch without
the lid or bread, or at 20 N/m. Track the slice after release, see the
transfer across the lip and keep the bowl in frame on its return.

Reviewed 464 frames in each of the workshop, OptiX and Cycles and
checked both worker projections (worst under 0.014 px). Additional
workshop close-ups straddle the solver contacts. Local comparison
keys include toaster, lever22, slot22, badge22, toast, crumb22,
crust22, pressed22, edge22, ladle, pin22, bowl22, tang22, short22,
floating22, floor22, bowl-gap22, flank22, load22, seat22, flight22,
firstbite22 and backswing22. Desktop inspected three older takes and
five films. The eight-part Breakfast Is Served export carries six tracks,
17 impacts, 18 rolls and five signals. Repeated export matched shots,
events and pose bytes. Reviewed both Director renders, the seven-shot
quarter-speed Over Easy, Pop-up and Steel and Springs throughout.
476 frames with stereo sound and zero measured mix delay. All 556
tests, typecheck and build passed.

### 23. Wire whisk, salad spinner and ice cube

The wire tips formerly met at a point and the ferrule had no running
clearance. Six roots now seat in a plug beneath a turned handle. The
three closed loops use the same paths as their capsule contacts.
Checked distinct paths even at 74 × 172.5 and 370 × 34.5 mm. The
spinner's overlapping rings and false solid wall are now two swept
bands with shared hull sections and 32 spaced ribs. Separate fins,
a spindle boss and an off-centre drop point leave a clear way in.
Project each spindle back onto its bearing and bound drive speed
under load. Sound follows recorded rotation through the coast.

At six turns both original cubes escaped below the rim. A first pass
kept them inside but a marble still crossed a fin by 2.08 mm. Testing
each spherical support in the rotating frame brought the worst measured
corner or ball overlap with the pan, fins and ribs below 0.041 mm at
240 Hz in the single, paired and eight-second trials. Ice on the bench
improved from 3.1 to under 0.05 mm. Shifted the starting cube on the
Curtain Call board by 2 mm. All 38 signals still fire through the candle
at 11.375 s with no water spilled. The clear finish now refracts through
the rounded surface and separate inward-facing air pockets at index
1.31. The workshop uses its real-time transmission preview. Frosted
stock has inset snow crystals. Keep the receiver in view during rotation
and track the sliding cube through the domino transfer.

Local evidence under `output/catalog` includes the whisk-tip, whisk-plug,
spinner-band, spinner-ice, spinner-marble, ice, ice-air, frost and three
lens comparisons. The nine studies cover 532 frames per implementation.
Repeated the three loads over 72 frames after contact refinement.
Inspected all 96 frames of long23 in each implementation as both
axles coasted down after six turns of preload. Both worker projections
checked against the workshop for all three sets.
Desktop inspected four films and three earlier takes. Reviewed all 160
frames of Ice Dance, Wire Whisk and Skating with stereo sound. New
axle mixes use byte-identical video, original shots, poses and events.
Measured zero delay in each decoded film. All 568 tests, typecheck,
production build and 56 native tests passed.

### 24. Wind-up motor, spur gear, bevel gear and rack and pinion

Replaced overlapping blocks with involute tooth lands, flanks and roots
on closed six-spoke wheels. Bevel pairs taper to a common pitch apex.
Checked 729 tooth combinations per pair over a pitch and the rack sweep.
The first spokes left inverted triangles in a transition to the rims.
Matched the transition rows and checked 6,386,040 faces without reversals
or collapses. External contacts see the cut teeth. The internal pair uses
a signed analytic constraint and the specified wheel inertia. Recorded
pinion error at opposite stops fell from 2.52 and 2.93 mm to under
0.000005 mm in the two bench trials. Earlier takes keep their stored poses.

Fitted the bored winding key and its reserve indicator, made the shafts
end at the journals even with a small follower and moved the corner
bearing off the Clockmaker indexing wheel. All four Clockmaker signals
fire. Adjusting Curtain Call slack by 0.4 mm preserves all 38 signals
through the candle at 11.375 s without a spill. Bearing sound now tracks
shaft speed and tooth rate, including disengagement and run-down. Frame
the sliding stock and its pinion together throughout a reversal.

Local evidence under `output/catalog` includes clockmotor, winder-rear,
spur, bevel, bevel-return, journal, socket24, skew-mesh, rack-stop,
reverse-shaft and two lens comparisons. Reviewed 628 frames per
implementation across ten studies, plus 144 close views of the small
shaft and the two bevel meshes per implementation. Both worker projections
checked against the workshop. Desktop inspected six films and two takes.
Watched and listened to A Turn of the Key (six cuts at quarter speed),
The Transmission, Quick Return, Spur Ratio, Bevel Corner and Wind Up.
All 384 frames checked with zero measured mix delay. All 586 tests,
typecheck and the production build passed.

### 25. Flywheel, cam and follower and crank slider

Cut seven openings through the flywheel and used the same continuous
spoked casting for external contacts. The old impulse limit cut a hand
start to 143 rpm. Both directions now reach 210 rpm at 82 and 410 mm.
The red ball's worst rim incursion fell from 0.429 to 0.040 mm or less.
A 14 mm marble also fits between the spokes and rolls away off the foot.

Moved the stem behind the eccentric, fitted a guide, a cantilevered
journal and a marked steel roller. Integrate the roller from tangential
travel, allow ballistic separation and seat only on compression. The
65% lift trial went from 2.64 mm interference to under 0.00001 mm.
The 26 g weight formerly stalled after 6.95 mm and sank into an early
version of the anvil. Now it rides upright over 33.06 mm of travel with
0.041 mm maximum incursion. The small idle cam no longer chatters.

Cut both wrist bores, carried the pin and link contacts with the crank,
and moved the shoe and wear strips clear at the inner dead point.
The shortest rod varied by 6.62 mm and stalled after 5.28 radians.
It now completes 37.79 radians in the two-second test, keeping pitch
within 0.00002 mm even at yaw. Earlier recordings retain their motion.
Drive audio follows shaft speed. Director now keeps the load, long
slide and departing ball in view.

Local evidence under `output/catalog` includes flywheel, flywheel-hub,
cam, cam-ring, follower-return, cam-tip, crank, crank-pin, crosshead,
short-arm, journal25 and three framing comparisons. Reviewed 552 study
frames and 184 detail frames per implementation. The 6,496 worker poses
matched within 0.010 pixels. Desktop inspected six films and three
earlier takes. Reviewed Connecting Rod, The Follower and Deflection
with audio. All 601 tests, typecheck and production build passed.

### 26. Ratchet and pawl, anchor escapement and Geneva drive

Replaced the backward teeth and plain bar with a pierced saw wheel,
a pivoting carrier and a steel toe profiled against the actual flank.
The raised arm no longer sags. Reverse travel is zero when locked and
12.74 radians when lifted in the reverse trial. The drive now makes 24
clicks without the eight false impacts, up from 19 clicks. Tested 10–36
teeth, including a light 36-tooth wheel at full wind with 434 clicks.

Set two garnet-red pallets on concentric locking arcs. Deliver the
impulse from the incoming pin speed so a short last solver step cannot
stall the clock. Fit the short pendulum bob to its rod and run the brass
strip along the grain. All shelf presets now check that panel inlays fit.
Beveling the unlocking corners removed 0.027 mm of interference on the
60 Hz path. A sweep of 27 pin counts found a minimum 0.0349 mm gap on a
99 mm wheel, including 24 subdivisions per preview frame.

Milled straight slots with rounded roots. Take up interpolation play in
the pin bush, keeping both recorded axes unchanged. Minimum pin clearance
was 0.179 mm in the 124 mm tests at 60 and 240 Hz. Fixed the disconnected
journal, seamed pocket walls, feed guide and odd slot decoration. Solve
the intermittent transmission in shaft coordinates and seat marbles
against the moving pockets. During development two marbles escaped,
then a measured overlap reached 9.91 mm. The final four and six slot
studies stayed within 0.035 mm at solver times. Earlier takes retain
their original paths. A fast feed can carry a marble past the outlet
until a later revolution. Director now includes the wheel and load
and returns to the flywheel during a long wind-down.

Reviewed 572 matched study views per implementation plus the full-wind
trials and an enlarged pin release. All 5,952 worker poses agreed within
0.006 pixels. At 320 × 180 the workers differed by an average of
2.49 levels per channel out of 255 across those views. Local comparisons under `output/catalog` include pawl,
ratchet-raised, pallets, short-bob, rod-short, exit-pallet, five-star,
feeder, tray-loss, tray-pocket and the framing changes. Desktop inspected
seven films and three earlier takes. Watched and listened to both renders
of The Clockmaker (all four marbles caught), The Pawl and The Escapement.
All four had zero measured audio offset. All 619 tests, typecheck and
the production build passed.

### Studio Audio integration after batch 26

Integrated the project’s Studio Audio 1.2.0 changes at dcad5b4 on this
branch. Checked the extracted native package, its offline mix smoke test,
the original Midnight take, four generated Studio mixes and the embedded
Clockmaker mix. Built both Desktop and Studio. All 631 application tests,
39 Desktop tests, 29 audio tests and both separate hidden-window Desktop
checks passed, including muted playback, cancellation and WAV export.

Re-rendered the unmodified Midnight recording at 1920 × 1080, 60 fps
with a new Studio mix. Inspected all 276 frames, checked the cut at
2.60 s and listened to the film. The 4,692 pose comparisons stayed
within 0.000001 pixels. Verified 220,800 reference sample frames at
48 kHz, 0.99966 correlation and zero measured audio offset. The raw
take has no embedded soundtrack. Its silent default remains available.

### 27. Desk fan, windsock and weather vane

Built a vented wire grille, a turned badge, a rear motor and pressed,
pitched blades on a driven hub. Collision now follows the gaps between
the wires and the actual moving paddles. Checked supporting planes of
the full rotor sweep against every guard triangle. A 6 mm bead could
still pass 2.67 mm through a blade *between* solver samples. Use eight
shorter physics steps near a fast rotor. Across the rebound at twelve
intervals per solver tick, the minimum measured clearance is now
0.714 mm from a blade and 0.181 mm from a wire.

The tapered sleeve has an open throat, a sewn lining and joined hems.
Its two bearings now meet the fork. The long thin variant clears its
pole even at full drop. A 22 mm marble falls inside and seats in the
taper within 0.04 mm. The cut pointer and recessed compass letters
clear the foot on short posts. Implicit bearing drag stopped the
lightest vane reversing 240 times a second. It now sweeps 0.918 radians
in two seconds at full resistance. Director follows the cloth and
pointer through their actual pivots.

Watch and thumbnails now use available solver positions between preview
frames. Portable 60 Hz takes keep their original tracks. They cannot
recover rapid impacts missing from the recorded samples, including the
bead test. Use the 240 Hz film for this motion. Fixed the audio verifier
when the preceding archive members leave the first sample on an odd
byte boundary, reproduced by the complete Cycles film The West Wind.

Inspected 504 matched views per implementation, 128 additional bearing
and contact views, the final 24-pose rebound and six views partway through
the strike. The first 2,976 worker poses agreed within 0.008 pixels.
The two workers averaged 1.96 levels of difference per channel out of
255 at 320 × 180. Local comparisons include fan-guard, fan-motor,
paddle-midpoint, windsock-fork, sock-cap, sock-catch, low-compass,
compass-rod, feather, vane-drag and the framing changes. Desktop inspected
earlier portable takes and the new films. Watched and listened to A Short
Squall with both soundtracks, The West Wind and Vane and Fan. All 500
distinct encoded frames passed comparison with zero measured audio delay.
All 643 tests, typecheck and the production build passed.

### 28. Sail cart, louvred shutter and reed whistle

Shared the curved canvas, its two rolls and the hollow whistle body
between contact, playback and rendering. The cloth markings share the
fabric surface. Stowing the sail leaves both crossbars and tied rolls.
The whistle has an open inlet, slot, three pierced holes and an expanding
bell. Its mounting post stops inside the lower wall. The cantilever bends
at fixed length after the recorded breath. Six driven contact segments
follow that motion. Each shutter blade carries its inlays and pin. The
jet follows the blade it meets. Blocking the first or third blade used
to reverse the two whistle results. Verified both with a stop on the sill.

A trial tread crept 228 mm at rest and bounced above the fan. Four
headings now drift less than 0.009 mm. Tested a 92.4 mm drop, five
approaches to the board edge and interpolated positions between ticks.
A 1.39 mm shift in a journal fell below 0.019 mm across the five trials.
Director follows the moving deck from either axle, the whistle at its
mouth height and the centre of the shutter.

In A Gust of Wind the loose line passed 16 mm into a tyre and the taut
line crossed the support. The stud now carries a ferrule. Tow lines
from this eye clear the wheel and can run over a rounded supporting
edge. The attachment inspector, solver and playback use the same bend.
Checked this single ledge with both eye orders and a rotated support.
Measured over 21 mm clear of the tyre, over 0.6 mm clear of the deck
and less than 0.26 mm of stretch in the new run. Previously recorded
motion retains its original extension. This routing does not model an
arbitrary series of obstacles. The complete parachute film follows
in the next batch.

Reviewed 648 matched frames per implementation across nine studies
including the tow and controls with the shutter closed or sail stowed.
The 9,168 worker poses agreed within 0.009 pixels. Mean channel difference
was 1.87 out of 255 at 320 × 180. Local comparisons include yacht-bounce,
yacht-axle, sail-tow, tow-ledge, reed-blown, reed-damped, wind-bore,
shutter-bearing and the changes to framing. Desktop inspected the old
takes and new films. Watched and listened to Under Sail, The Reed and
Through the Louvres. All 496 frames passed comparison with zero measured
audio delay. All 656 tests, typecheck and the production build passed.

### 29. Paper glider, balloon, ping-pong ball and parachute

The keel and wings form a closed fold with inlaid colour bands. The
contact hulls use the matching sections. Replaced the old dart's
4.76 mm floor penetration with a contact correction at the real edges.
Sixteen fast launches spanning both size axes, mass and trim stayed
within 0.04 mm, including interpolation at 960 Hz. Director follows the
skid after a glancing strike instead of finishing on an empty chime.

The balloon tapers to its cinch, bow and turned mouth. Its integrated
volume matches the fill used for buoyancy within 0.2%. Checked the
tracked knot, changing cord angle, weight in shot and free rise and fall.
The ball's equator and three-dot mark lie on the rolling radius. Resizing
a hollow ball for a guide now scales the mass by area. Covered its
trampoline return, wind travel, rail exit and contact with a tone bar.

A vent is an aperture through the lining and outer cloth. Both the
editor and solver use the actual canopy. A 20 mm ball passes through
a 64% opening and rebounds from closed cloth at the same offset.
Viewed 0, 4, 64 and 90% vents and also tested the topology at 36%. All twelve rigging lines
and twelve spokes meet their seats. The parcel, rig and open canopy
move together on the recorded rigid track. There is no cloth solver.
In A Gust of Wind the shelf clears the canopy by over 1 mm, the latch
signals at 0.904 s and the chute at 1.025 s. The chime sounds at
1.225 and 1.475 s. Director takes the actual landing over a latch tap.

Reviewed 792 matched frames per implementation across eleven studies.
All 5,664 worker pose projections agreed within 0.022 pixels, with a
mean channel difference of 1.25 out of 255 at 320 × 180. Local comparisons
include dart-fold, glider-landing, balloon, pingpong, parachute, parcel,
seam29, vent29, plane-director and anchor-director. Desktop inspected
old takes and new films. Watched and listened to A Gust of Wind on
both workers and the four close studies Paper Landing, The Anchor,
Two Vents and Precious Cargo. All 936 frames passed the comparison
and audio measured zero delay. A private source ZIP produced matching
scene streams, camera, hits, poses and embedded sound for 26 films and
takes, including the original Midnight. A separate fresh browser export
of A Gust of Wind repeated every pose, hit and camera key. Seven of the
307,200 freshly mixed PCM samples differed by one 16-bit count. Playback
preserves the embedded mix. All 670 tests, typecheck and the production
build passed.

Rechecked both revised Director moves with the hardware regression
script. Reviewed another 14 instants on each worker for each film.
All 112 poses agreed within 0.0008 pixels, with the plane and the
balloon anchor held in shot through the final frames.

### Flight regression timing

The first remote run of d3ca7d4 reached the default five-second limit on
three simulation tests that passed locally. The unedited wind take is now
a lazy read-only control. Mutations still solve a fresh design. Split the
two whistle thresholds, blocked louvres and independent ball interactions
into named cases. The heavier wind comparisons have their own 15-second
limit. No production settings or assertions changed.
All 673 tests passed locally with the default workers and timeouts,
followed by typecheck and the Pages build.

### 30. Suspended and turned metal

The struck surfaces are closed meshes shared by the workshop, both film
workers and contact queries. Threaded the gong slings through round
bushings and seated both hangers on the frame. Bent a continuous triangle
with rolled ends, an open corner and a loop around the apex. Adjusted
the bend after a 1.61 mm miss on the standard pendulum. The cymbal rocks
on its felt mount with the cup, screw and grooves in the same assembly.
The bowl has a rolled lip, a radiused well, clean diamond inlay and a
cushion sized to its foot. Placement checks the actual hollow metal
against a ball or oriented block. Camera bounds follow the suspended
rim and include the striker above the bowl.

A heavy drop through a light cymbal used to cross the rim and produce
seven signals. Local substeps, seated pivots and contact events now
give one strike. Frame and return spring motion alone are silent.
Measured ten moving studies at 240 Hz and at four subdivisions per
step. Peak striker intrusion stayed below 0.035 mm on ticks and 0.076 mm
between ticks. The lower bar swung from +0.986 to −0.955 radians. Moved
the Kitchen Orchestra music box 0.8 mm to restore the 3.854 s closing
chord after contact order changed. The original timing, shortened-run
and miss assertions all pass.

Reviewed all 852 matched frames per view in the workshop, OptiX and
Cycles. Across 4,704 projected poses the worst deviation was 0.0084 px
or less. Mean channel difference at 320 × 180 was 1.55 out of 255. The
largest difference was a steel highlight. Local comparisons include
gong-pin, music-bridge, eyelet-fit, triangle-corner, red-loop, bend,
cymbal-strike, cymbal-pivot, bowl-chasing, bowl-roll and bowl-seat.
Inspected four older takes and five films through the Desktop bridge.
All twelve fresh exports repeated poses, events and camera direction.
The new browser mixes differed at 53 of 2,304,000 samples by one 16-bit
count. Reviewed and heard all 504 frames of The Aftertone, Lower Bar,
On the Lip and Across the Well. All four measured zero audio delay.
All 690 tests, typecheck and production build passed.

### 31. Snare, tambourine and maraca

Fitted the rods to the lugs, separated the screws, added the lower skin,
saddles and eleven snare wires, and kept the sliding head level through
the stops. A 74 g marble used to cut 18.24 mm into the 60 N/m head.
Substeps and a seated guide brought that down to 0.03 mm. The turned
tambourine rails leave the windows open. Ten pins carry two dished
plates apiece with separate positions, exchanged momentum and measured
stops. The film streams their brass finish and individual transforms.
The two lips met and split through both the 1 and 13 mm settings.
Replaced the projecting maraca diamonds with flush triangles in a
closed turning. The knob and gourd rest on the table together. Seed
travel follows the gourd in three dimensions. The Director resumes the
marble after the rim strike.

Checked contacts between 240 Hz poses at four subdivisions. The marble
stayed within 0.035 mm of the rails and grip at their deepest contact.
The stacked ring stayed within 0.071 mm of the moving head. Extended the
strike to seven seconds and checked the idle stack for five. The late
rattles stopped with the rocking frame and the idle stack was silent.
Inspected three older takes and five films through the Desktop bridge.
Five pre-change takes retained every pose and event through film export.
Their recorded penetrations remain in those takes. Pin travel uses the
available sample rate since legacy takes store only the frame body.
All fifteen fresh exports repeated the same poses, events and shots.
Sixteen samples in the browser mixes differed by one 16-bit count.

Reviewed 1,056 main frames, 540 contact close-ups and 180 additional
views per system in the workshop, OptiX and Cycles. The worst deviation
across 7,072 projected poses was 0.015 px. Mean channel difference at
320 × 180 was 1.54 out of 255. The largest was a reflection on the
upper hoop. Checked the actual rolled jingle edges against the marble
through the stack, with a worst overlap of 0.051 mm. Local comparisons
include snare-stop, snare-wires, snare-head, tambourine-rim, tambourine-slide,
tambourine-travel, maraca-handle, maraca-paint and maraca-ferrule.

A moving macro with a continuous camera caught a one-frame delay in
the native temporal filter. Frame 22 showed the brass above the hoop
despite correct rigid receipts. The worker had traced adjacent frames
with the output frame's lights and flexible meshes. Commit `9349285`
looks up both streams by traced exposure and skips rigid reprojection
of moving details. Checked frames 17 to 28 in Cinematic, Production and
Cycles. Within each native mode, the isolated frame 22 and its counterpart
in sequence were byte-identical. The hardware regression now checks
the same property during a confetti burst and a smoke trail. See local
pin-exposure and pin-registration comparisons. No archive change.

Reviewed and heard all 600 frames across The Backbeat, Skin and Brass,
The Pair and Off the Step. The four measured zero audio delay. The
native suite passed 57 tests with ten research exercises ignored. All
707 app tests, typecheck and production build passed. Confirmed the open
centre between the rails at exactly zero offset. Repeating the impact
and stacked scenes after
this change preserved trajectories and events.

Checked exposure changes across the local gallery. Refreshed 38 older
native clips with changing details inside continuous shots (4,192
frames in total) plus the original Midnight render. The local input
manifest is `output/catalog/reprint-list.json`. Single-frame cuts and
static streams were unaffected. Cycles never uses this filter.
Reviewed all 4,468 replacement frames including the original take.
Verified 27,156 poses and zero delay for all 36 soundtracks.
Earlier copies are under `before-exposure-fix`.

### Desktop drop and fractional preview duration

Replayed the original Midnight file through Windows Entered, Pending
and Submit events in an isolated GPUI window. Caught a second problem
after import. An MP4 edit list had shortened 56 frames at 12 fps to
4.666 seconds. With the new common movie clock the same images read
back as 4.666667 seconds. Retained the strict verifier. Repeated silent
and stereo delivery, including ProRes with exact PCM. The 7, 12, 24,
59 and 120 fps checks all measured zero audio offset.

The hidden test now exercises an actual hardware filmstrip, preview
and full movie. Inspected ten stills, all 56 preview frames and all
276 frames of the fresh 1080p60 silent delivery at 4.6 seconds.
Rechecked the input digest, 11 parts, 17 tracks and 38 cues. Evidence
in desktop-midnight-full. The refreshed Studio and close films retained
their encoded audio. Their 4,692 and 2,346 projected poses respectively
matched the recorded motion to within 0.001 pixel. The local screening
room links the new silent movie and four sound versions plus
the comparison crops for the moving eyelets and bow.

### 32. Castanets, kalimba and music box

Both hollow wooden shells now turn about the same contact plane. The
upper rim closes against its mate at 0.304 rad and sounds on contact.
Removed pivot drift and overtravel. The five kalimba tines have separate
balanced springs, flush playing tips and bearings over a bound hollow
soundboard. The opening runs right through to the chamber. Substeps
and contact recovery against the moving surfaces reduced the deepest
measured overlaps from 6.05 mm on a tall kalimba to under 0.04 mm.
The two castanet sizes and the stock pair stayed within 0.045 mm at
five subdivisions per 240 Hz tick.

The music box has bored uprights, a bow, a guided latch and 17 studs.
Each of seven polished teeth loads against a pin, releases and rings
according to the recorded phase and note. Removed braking from contacts
inside the mechanism. The 94 rpm setting now runs evenly between plucks.
The marble used to pass 7.99 mm into the start button. A closer check
of the complete orchestra found a second overlap of 0.915 mm on a tooth.
After seating both, measured at most 0.04 mm on the actual blade meshes
between ticks. Added a mesh regression against the film vertex stream.

Shifted the box across the bench by 0.7 mm to catch the last tine's
deflection. Checked all three ramp lengths. One missed, one ran faster
and the stock chord sounded at 3.850 s. Retuned The Curtain Call's cable
allowance from 33.75 to 30.025 mm for the revised instruments. Replayed
the intact chain and its fault cases. All 38 signals, zero spill and
the 11.375 s finale returned in the intact machine.

Five older takes retained their original 60 Hz samples and events.
Old drift and sub-frame penetrations remain in the recordings.
The individual teeth reconstruct from the available axle and note
timing. Indexed the notes per instrument and checked every sample of
nine films and two older takes against the unindexed animation.
The fourteen fresh fixtures repeated their poses, cues and cameras.
The browser mixes differed by at most one 16-bit count. Tested the
Desktop bridge on three older takes, three close films, a comb study
and the full example. The local offline package matched the source
compiler on 40 films and takes, including Midnight.

Reviewed 1,080 general frames and 204 individual contact frames in each
of the workshop, OptiX and Cycles. Across 14,364 projected poses the
maximum error was below 0.015 px. Mean channel difference at 320 × 180
was 3.10 out of 255. The largest difference was the polished cylinder's
reflection at high speed. Local comparisons include clapper32, lips32,
saddle32, aperture32, centre32, drop32, governor32, comb32 and glide32.

Recreated all 14 original examples and 411 shelf and finish combinations
in the workshop at `e7ff9a1`. Reopened all 425 portable recordings,
including circuit and water data. Of these, 317 combinations and 11
examples span the 100 kinds now supported. All 328 passed RG Film
round trips and scene compilation at four sample times. They preserved
823 body tracks and 1,590 cues. The other 97 await their adapters.
The old Midnight simulation and the original download differ only in
the measured compute time. Reuse local base100 and readall.mjs after
the remaining families land.

Widened the opening shots so the falling marbles stay in frame.
Inspected the workshop shots and all 624 final frames of A Single Clap,
Five Little Keys and First Light. Listened to the two Studio mixes and
the workshop score. All three measured zero delay. The Kitchen Orchestra
uses 16 parts and 12 moving tracks. The 6.5 second Director film has 33
signals, 30 impacts and 99 rolling events in three shots. Reviewed all
195 OptiX frames with sound. The 2,340 poses projected within 0.001 px.
Reviewed the same edit in Cycles at 12 fps, all 78 frames and 936 poses.
Maximum error was 0.000383 px. Both soundtracks measured zero delay
with 0.99986 correlation. All 725 tests, type checking and the workshop
build passed.

### Studio Audio integration after batch 32

Brought the wooden ramp change at 9315453 into this branch. Rebuilt
Desktop and Studio and checked 35 standard Desktop tests, four offline
bridge tests, two hidden-window tests and 31 Studio tests. The 29
targeted app tests, type checking and production build passed. The
private package compiled the same 40 recordings and films as the
checkout, including all binary streams. Reopened the original Midnight
take and checked the digest and counts again.

Regenerated eleven gallery soundtracks. The new cache keys retained
identical WAV content for these films. Of six additional examples,
the table, room and orchestra mixes changed with wood contact. Compared
the table and orchestra by ear. Local kitchen-studio121 carries the
revised 312,000 sample frames under identical picture. Measured zero
offset and 0.99992 correlation against Studio PCM. The original film
continues to use its embedded workshop soundtrack.

### 33. Header tank, stopcock and rain gutter

Added a continuous bent spout, a bored glass wall and a calibrated
gauge. Separated the pool, rim and glazing. The water has a complete
underside, a meniscus and ripples from incoming jets. Integrated the
stopcock bowl profile to convert volume into height. Its butterfly
disc turns with the spindle, clear of the legs at both stops. A metal
strainer spans the throat. Replaced the stepped collision proxy with
the actual flared turning. Seated the gutter trestles at its pitch
and made the brass marks flush with the bed. The worst measured marble
overlap was 1.386 mm on the old bed. On the three new assemblies
contact stayed within 0.04 mm between ticks.

The visible channel follows the actual entry, travel time and lateral
offset. The water turns down beyond the lip. Corrected the disconnected
spill, the flow through a near wall and the jet through a receiving
corner. Checked two extra shots grazing rotated intakes and added
regressions on the rendered vertices. The recording measures the
amount in each vessel, discharge and overflow at 15 Hz. Wave forms,
ballistic spray and the path over a rim are reconstructions from these
samples and release events. Lost overflow is not routed a second time.

Fixed a repeating valve sound. Continued bubbling follows the measured
flow, including a closed overflowing bowl. For fixed installations
Director can now follow one route over successive receivers and return
to the source when it empties. Tested framing at 120 Hz. Retained
saved film cameras and audio. The workshop Share panel, CLI and
Desktop now distinguish fluid and circuit samples from body tracks.
Checked 12 Desktop imports and the real file drop in a hidden window.
Reviewed 10 board, 47 preview and 231 production frames of the saved
two-shot edit. Its 1080p60 movie has 3.850 s of stereo sound.

Six earlier takes preserved all recorded bodies, events and levels.
Fourteen new fixtures and seven Director exports repeated the same
shots, poses and signals. Mixes differed by at most one 16-bit count.
Reviewed 1,008 matched views in each of the workshop, OptiX and Cycles.
The 5,736 projections agreed within 0.0075 px. Mean channel difference
was 4.10 out of 255. The largest variation was shadow brightness
through several panes of empty glass. Local comparisons include tank33,
strainer33, clearance33, swept-bowl33, spill-gutter33, trestle33, sheet33,
stopcock-view, gutter-view, receiver-view and head-view.

The Waterworks has four wet parts on ten wooden supports and no rigid
tracks. Reviewed all 231 OptiX and 116 Cycles frames of the nine-shot
half-speed version. Listened to the original and revised workshop mixes
and the Studio track. Both remixes kept the original video streams,
with zero measured delay. The revised four-shot Director cut follows
the installation in real time. Reviewed all 93 OptiX and 47 Cycles frames.
Both mixes measured 0 ms delay with correlation 0.98722. Maximum
anchor error across the two cuts was below 0.002 px. Passed the
native water shader tests, 36 Desktop tests and the drop test.

The 738 workshop and renderer tests passed, as did type checking,
the production build and water-only sharing in Chrome and Edge.
The screening room decoded 503 movies and checked all 103 gadget links.

### 34. Water wheel and cork float

Built a bored pair of journals with bronze collars, two inlaid rims,
six fitted spokes, twelve folded brass-edged paddles, an outboard
crank and a pitched collector. Replaced the disc contact with the
working rotor and seated a marble between the blade faces. Sampled
the actual surfaces at and between 240 Hz poses. The ball used to
sink 3.13 mm into a brass tip and 0.59 mm into the tray. Both now
clear by at least 0.016 mm. Opened up the stopcock stand by 1.8 mm
per side for reseating the wheel in One Last Drop.

Reconstructed closed runoff around the moving timber, split the
central jet around the hub and moved overflow down from the axle to
the tray. Checked over 4.6 million wet vertices in nine passes.
Turned the cork and made both enamel bands flush. Replaced the
upright buoyancy approximation with immersion at the recorded tilt
and corrected launch speed at low drag. Lever intrusion fell from
1.375 to 0.063 mm and weight intrusion from 0.585 to 0.021 mm.
The jet bends away from the crown and rim, including glancing hits
on a tilted float. Checked the spray and stream against cork, bed
and walls at 120 Hz in seven installations. Adjusted the slack in
Curtain Call to keep its final cue.

Routed cord over the tank, wheel and shoe with a swivel at the
weight, including its trip into the next receiver. Checked the
animated rope surface at 240 Hz in five new and two older takes.
The old standard crank datum resolves to the new outboard pin.
Custom coordinates and saved poses stay intact. If a recorded span
is too short, the line reaches both eyes under tension. One stress
fixture needs 55 mm more cord to clear the rim at the start.
Liquid detail and hanging slack are reconstructed between samples.

Reopened 16 earlier takes. Repeat exports retained identical poses,
cuts, signals and water samples. Audio varied by at most one 16-bit
count. Reviewed 1,008 original workshop views, 524 corresponding
views in each worker and revisions including 1,452 matched workshop,
OptiX and Cycles frames. The 5,848 projections agreed within 0.0092 px.
Mean difference was 4.01 per channel out of 255. Matching refraction
at the water surface reduced a brightness difference on submerged
cork. Layered glass and water still differ in reflected light.
Local comparisons include crankpin34, wedge34, tray34, millspill34,
bark34, floatarm34, flow34, rimroute34, loop34 and receiver34.

Reviewed every frame of the new four-shot One Last Drop in Desktop
(10 board, 62 preview and 306 production frames) and Cycles (77).
The last shot holds on the wheel as it slows. Also reviewed all
306 OptiX and 123 Cycles frames of the eleven-shot half-speed edit
In the Current. Listened to both edits and their Studio mixes.
Measured zero sound delay, correlation above 0.9995 and less than
0.0008 px of camera error. Both Studio versions retained identical
video streams. Passed 751 tests, type checking, production build,
59 native tests and the Desktop drop and render test.

### 35. Siphon, sponge and drain grate

Replaced the solid plug, kinked elbows and loose primer with a
continuous hollow wall, bored unions and a spindle in a bronze
saddle. Checked the wall is closed at both bore limits and four
length and height combinations. The workshop uses a view-dependent
reflection on the glass. Both offline workers already used dielectric
glass and kept identical scene streams across the reflection change.
Bubbles follow integrated 15 Hz discharge. When the intake draws air,
the leading edge of that air runs round the bends towards the nozzle.
Small bubbles and drops are reconstructed, as is the capillary front.

Replaced detached discs with recessed cells on five faces of the
foam. Removed the repeated dark border and the texture jump over
the round-over. Checked 27 sizes at maximum porosity. The minimum
dot product of face and mean vertex normal exceeded 0.63. A closed
outlet left a phantom second patch. Counted 44 premature wet vertices
even with a working high tap. At 0.22 s both cases now have zero on
the right. At 0.33 s only the live high tap has reached that side.
Repeated the test on a backward seek.

Set the screws flush, opened twelve slots around eleven eased bars
and matched the pan section to the recorded capacity through the
whole rise and fall. Redirected streams which cut up to 2.07 mm into
the foam or 0.63 mm into the drain lip. No intrusion over 1 µm in
43,262,993 samples of liquid geometry at 120 Hz across eleven scenes.
Checked rolling contact against the final meshes at 1,920 Hz.
Closest gaps were 16 µm at the bend, 35 µm on the pad and 8 µm
on the grate. The marble rolls off the rounded foam instead of
hanging on an invisible corner.

Reopened nineteen takes and repeated film exports with unchanged
motion, cuts, signals and water. Mixes differed by at most one PCM
count. All 425 pre-branch recordings retained their tracks, events
and traces. The reader accepted 339 shelf takes and twelve examples.
Reviewed 984 original workshop views, 504 matching frames per worker
and a first revision of 396 frames per worker. The final set includes
1,080 matched frames per view across the workshop, OptiX and Cycles.
Across 6,312 projections the maximum error was 0.00581 px. The
backends differed by 2.40 RGB levels on average. The largest
per-frame difference of 26.64/255 came from a submerged camera
10.33 mm from the narrow intake. At 128 and 96 samples the gap
remained 25.82. The hollow bore and liquid are visible in both.
Indirect lighting and rough refraction differ at these angles.

The new `--wicking` worker check covers the same eleven-piece machine
as The Thirsty Sponge. Inspected ten matched frames from first
contact to air break, including two compared against a continuous
OptiX render. Different peak face counts in partial jobs used to
shift the acceleration structure and change the shading of the jet
by up to 164 levels. Reserve the actual geometry's index capacity
on every run. Direct seeks and the continuous window now agree at
every pixel for frames 17 and 32. Repeated on the wheel at 25 and 214.

Dropped the film into the Desktop hardware test. Reviewed the board,
66 preview frames and all 330 frames of the 1080p60 movie. The
fixed installation has three signals and no moving body tracks.
Concurrent stress with several GPU workers produced a CUDA 719
and a Cycles illegal address. The precise cause is unconfirmed.
Replayed the affected frames and both complete jobs separately
without errors. Reviewed all 66 Cycles frames and the eleven-cut
half-speed One Last Bubble at 264 OptiX and 132 Cycles frames.
Maximum projection error for the movie checks was 0.000721 px.
Listened to both edits and their Studio mixes. Audio lag measured
zero and the Studio remuxes preserved the encoded video.
All 763 tests, type checking and production build passed. Native
library tests passed 59 with ten opt-in tests skipped.

### 36. Watering can and Archimedes screw

Rebuilt the tipping vessel as one hollow enamel shell with two
curved, graduated sight glasses, rolled rims and a glazed top.
The flower follows the wall. The return and feed now have tangent
bends, the brass eye follows the handle and the spout turns in a
fixed rotary union. The outlet and falling jet stay aligned. A
turned shoulder closes a visible gap at a handle stop. Measured
11.7 µm minimum separation on a supported crossbar at 480 Hz.
Replaced the conical water surface with a plane. Integrated the
immersed section of the tilted liner to find the height at the
recorded volume. The same plane determines pressure at the tap.

The screw now has a closed three-turn flight with a rolled edge,
an open inlet, a bored glass sleeve, fixed delivery manifold,
a knurled knob and two bolted feet. Unwrap the recorded shaft
phase and carry the charge up the pitch. Fit the horizontal
surface between flights by integrating each chamber. Reject false
intakes caused by rounding between 15 Hz level and discharge
samples, including the last fraction of a turn as supply ends.
On five working screws checked 48,045,012 vertex, edge and face
samples at 240 Hz. Minimum clearance was 0.181 mm. The greatest
error in enclosed volume was 0.054% of capacity on those screws
and 0.258% on the cans. Repeated the wet traces across sixteen
size extremes, with 0.319% maximum error and no blade crossings.

Tank connections now clear the lip and reserve space for the pan.
Check each foot separately on shelves, the board or a drain.
Verified 33,825 combinations of screw dimensions for outlet
clearance. Recognise only the former initial shaft height within
the normal pose tolerance. Fit the bearing, feet and delivery to
that recording. Old stress takes forced through the floor retain
the original axle, so the barrel can still run through the bench.
The previous placement check rejected those three layouts by
15–47 mm. All now seat at zero in a fresh solve.

A slow rising cork could miss its cue between buoyancy impulses.
Measure upward travel over solver ticks. Set the valve and line
length in The Curtain Call to suit the new pressure and weight.
All 38 signals fire, including the last candle at 11.375 s.
One Last Drop retained the same events and water trace.

Reopened fourteen original 60 Hz takes and compared twenty
repeated dense exports. Motion, water, events and cuts matched.
Web Audio differed by at most one PCM count. All 425 archived
takes opened, with 343 shelf variants and twelve examples
accepted for film. Reviewed 912 original workshop views and
588 original frames per worker. The comparison set includes
1,016 matched frames on each of the workshop, OptiX and Cycles,
plus subframe checks of the handle stop. Maximum error over
3,592 projections was 0.0115 px. Mean absolute RGB difference
was 3.25 levels, peaking at 12.45 under water at the pickup.

In The Uphill Stream the can starts at 0.154 s, the screw
delivers at 1.329 s and the drain responds at 1.504 s.
248.37 mL passed the grate with no spill. After the supply
falls below the pickup, the last charge exits around 3.6 s.
Reframed the automatic five shots to see the handle tip and
the water travel uphill. Cut Three Turns from the same
recording at half speed with nine closer views.

Reviewed both workshop edits and the complete films. The
Desktop file drop produced ten board frames, a 54-frame
preview and 270 frames at 1080p60. Cycles rendered the
same five shots in 72 frames. Reviewed 270 OptiX and 108
Cycles frames of Three Turns. Both Studio Audio editions
kept the encoded picture intact. Heard the films and
measured zero audio offset. Chrome and Edge both passed
the Share, RG Film and portable take test at 240 and 60 Hz
with a 15 Hz water trace. Checked 56 film and take round
trips directly with both source runtimes, including
nonsequential exposures and the original Midnight file.
Reviewed the fourteen documented hardware test frames
on both workers. The largest mean RGB difference was
5.39 levels or less on a scale of 255.

For local review see `output/catalog/index.html#the-uphill-stream`,
the can and screw reels, `short36-before-after.jpg`,
`fitting36-before-after.jpg`, `uphill-studio/film.mp4` and
`brass-studio/film.mp4`. Reproduce the worker comparison
with `uphill-test` in [INTEGRATION.md](INTEGRATION.md).

### 37. Battery pack, flexible lead, pressure pad and lamp

The first electrical batch reads the existing circuit changes, even
without moving bodies. The lamp has a hollow 0.78 mm wall and a
continuous nine-turn filament. One light slot drives its colour,
emission and illumination. Other lights keep their own slots.
Replaced the orange shell over the lit bulb and the loose wire ends.
Rebuilt the three cells with polarities and stripes cut into their
curved wrappers. The early overlay flickered in the workshop at
a shallow angle. Checked winding, normals and net printed area
across both orientations and three sizes. Fitted the rocker,
terminals, knurled grips and charge bars into the pack.

Two leads sharing a post now stack in separate sockets. Fitted
the strain reliefs to the routed cable. A loose A end no longer
displaces the attached B end. An unreachable plug stays visibly
disconnected. Solved a service coil for spare length, including
the twelve-metre loose lead. The first routing pass left long
loops standing up between adjacent boards and a tight turn
crossed a raised terminal. Extended the horizontal run and
reserved length for both bends. Checked 294 combinations of
width, span, length and attachment. The built-in power and
theatre circuits clear the moving hardware throughout. The tests
check neighbouring wires and nonadjacent turns.

The old pressure key could travel beyond the springs and even
close while unloaded. An implicit return spring, counterbalance,
bearing guides and four rubber stops now hold the same axis.
Twenty of ninety initial load trials gave the wrong state.
Repeated with 225 combinations of key mass, load, spring and
solver rate from 60 to 960 Hz. All gave the expected state
with worst settled travel error under 0.09 mm. A sustained
weight holds the key down and a lighter impact can still
flash the lamp briefly. A change to the can valve compensates
for the switch timing in The Curtain Call. All 38 cues fire,
including the final candle at 11.375 s.

Reviewed 1,124 initial workshop views and 644 initial frames
per worker. Reviewed 1,318 matched views per path after repairs,
including 82 single-tick samples around contact, stop and rebound.
The largest error across 6,472 projections was 0.00252 px.
Mean absolute RGB error was 2.20 levels of 255. The largest
difference, 16.4, was a reflection viewed straight through the
small bulb onto the brass socket. An interim comparison mixed
two revisions of the service coil. Re-rendered both workers
from the same revision. The worst frame in that trial fell
from 20.26 to 3.06 levels.

Reopened 21 earlier takes, preserving poses, events and readings.
Twenty-six repeated exports matched for motion, events, cuts
and audio. All 425 archived takes still open. 357 shelf variants
and 12 examples can be filmed. Checked 73 source round trips,
including seeks, old films and the original Midnight recording.

The two lamps in series share a current but have separate recorded
power levels. Compared 3 V and 6 V across 32 and 54 ohms in both
workers. Doubling the voltage raised each winding's power fourfold
within trace precision. The `--circuit` mode of
`scripts/check-catalog-workers.mjs` also checked the pad drop,
charge gauge and filament in 16 paired frames. At 24 fps the lamp
turns on between frames 7 and 8 and off between 77 and 78. All four
sparse native renders matched the corresponding continuous frames.
Reopened the exported circuit in Chrome and Edge via Share.

The original single Director shot stayed with the weight for the entire film
and missed the lamp. The new five shots follow the fall, press,
light, dwindling charge and darkening filament. A momentary contact
prioritises the flash. In a clean Desktop profile, dropped the actual
film on the GPUI window. Checked ten board pictures and watched
all 54 preview frames and 270 production frames (1080p60)
of **A Little Light**. The winding goes dark between frames 194 and 195.
Also inspected its 108 Cycles frames and the nine-second half-speed
edit **The Last Joule** in full, 270 OptiX and 108 Cycles frames.
Listened to the workshop and Studio editions of both films.
The separate 24-bit Studio mixes retained identical encoded video
and measured zero audio offset. 788 tests, typecheck and build passed.

Local evidence in `output/catalog` includes the cell printing,
spring, stack and bulb comparisons (`print37`, `spring37`,
`stack37`, `lamp37` with `-before-after.jpg`). The five reels
end at `index.html#a-little-light`. The open-switch, series,
parallel, discharge and spent-pack recordings are independent
of both the Studio mix and the 60 Hz preview.

### 38. Bar magnet, reed switch and electromagnet

The enamel, centre band, steel pole shoes and suspension bush now
form one rounded blank. The back reads correctly and both faces
tile exactly once. Removed the proud collar and end caps. Checked
the suspension cable through the full swing, including the ferrule
in The Invisible Hand. The 3 mm cord clears the moving bar by
at least 1.31 mm outside its seat. The bar on the rising cork
in The Curtain Call cut up to 0.626 mm into the surface. The
largest remaining error measured 0.018 mm. Retuned the can valve
to 1,096. All 38 cues still fire, ending at 11.375 s.

A pair of strong 5.3 g bars could penetrate 5.01 mm and its
centre drifted 90.9 mm in two seconds. Each pole pair now
shares one saturation limit and equal opposite forces. Recompute
the forces within a step as the bodies move, while retaining
the original circuit clock. Maximum drift was 0.916 mm and
contact error 0.027 mm. The strongest coil previously let a bar
sink 4.27 mm into its core. The new peak was 0.023 mm.

Millimetre-scale contact queries relative to the moving body
and a separate analytic ball check caught overlaps that metre
scale queries missed. Checked a steel marble, roller, weight,
coin and guided bolt. Initial penetrations of 3.60, 4.16, 4.03,
5.75 and 2.35 mm fell to 0.027 mm or less. The first sliding
bolt correction still left a 3.42 mm overlap. Seat the free bar
against the moving shaft without shifting the guide. Across
five solver rates, three lengths, three masses and three field
settings, all 90 active ball trials settled against the bar
within 0.034 mm and all 45 controls kept clear.

Sealed the 0.52 mm glass wall to the feeds, soldered the spring
leaves to the pins and set the silver buttons 3.36 mm apart.
They meet on a single plane at the recorded switch tick. The
recording is binary. Tests exercise repeated and reversed seeks.
Twenty additional relay trials at 60–960 Hz distinguished a
46–50 ms pulse, a miss and a sustained hold. In **The Holding
Field** the contacts close on tick 47, the lamp and coil lose
power on tick 723 and the contacts open on tick 724.

Built a continuous helical winding with two curved leads,
pierced flanges and fitted supports. Checked 81 lengths apiece
for the magnet and solenoid bobbins. A tail clipped a long
flange by 0.509 mm on the first attempt. The only remaining
embed is the enamel bedding into the sleeve at the two bends.
Reversing the leads reverses the pole bands. A zero-strength
coil shows current on its pilot while both bands stay neutral.

Reviewed 1,466 initial workshop frames and 1,748 final matched
views per path, including 222 individual solver samples at
contact and release. The largest error across 4,860 projections
was 0.02534 px. Mean absolute RGB difference was 1.88 levels
of 255. The largest was 7.35 on a long part. In the permanent
`--relay` hardware check, both workers closed the contacts at
frame 5 and reopened them at 73. Four direct native seeks
matched continuous playback exactly.

Reopened all 425 archived takes. 365 shelf variants and 12
examples can now be filmed. Checked 89 source round trips and
preserved all 24 pre-repair recordings. Repeated exports of
the new designs, the relay and the supported examples matched
for poses, events, cuts and audio. A one-unit PCM discrepancy
exposed non-deterministic summation of overlapping stereo
voices. A fixed pairwise mix gave identical samples in 20
repeats apiece in Chrome and Edge. Confirmed the real Share
download, circuit readings and Director cuts in both browsers.

The Director previously spent most of this film on the spent
starter. The new cuts cover the falling bar, reed, holding coil
and lamp. A short pulse gets a lamp shot immediately. Rotated
the bench through 12 angles and reversed the order of its parts.
All 24 pulse and hold trials kept the original switch timing and
the centre of the current subject in frame at every solver tick.

Dropped the film on a clean Desktop window. Inspected the ten
board images, all 54 preview frames and all 270 production
frames at 1080p60. The lamp goes dark between frames 180 and
181. Reviewed the 108-frame Cycles edition and **Silver Contacts**,
a seven-shot half-speed edit, in full. An 18-frame focus test
through the glass placed the sharpest image of the silver
buttons 1.07 mm nearer the camera. Checked all 270 OptiX and
108 Cycles frames of the final edit. Listened to both films
with workshop and 24-bit Studio source audio. The alternate
mixes retain the same encoded pictures with zero audio offset.

The local evidence in `output/catalog` includes the inscriptions,
light pair, steel ball, switch, flare and focus comparisons
(`letters38`, `bang38`, `steelball38`, `closure38`, `flare38`,
`focus38` with `-before-after.jpg`), `holding38-discharge.jpg`
and `index.html#the-holding-field`. All 800 tests, typecheck
and the local Pages build passed.

### 39. Geared motor, solenoid and buzzer

The motor now has a vented can, seated bearings, an inlaid crank
and a swivelling pin. Referencing the turning wheel made a coupled
shaft swap ends repeatedly and cut through the casing. Select the
journal in the stationary mount's frame. Checked the back drive
and front gear train in reverse and at two rotated orientations.
The 80 mm rotor reached 17.24 revolutions per second. The heavy,
braked wheel under a weak supply drew current without reaching
the turning threshold.

A light 12 V plunger overran the guide by 10.36 mm at 240 Hz and
24.10 mm at 60 Hz. A separate joint motor also pulled it back
while fully energised. Solve the force, damping and spring together
within the electrical tick. Seat the steel rod in the bore and
extend the spring between its two shoulders. Sweep the face against
the load and record the first powered crossing at the corrected tip.
Across 675 trials from 60 to 960 Hz, every stroke stayed within
the stops to 0.001 mm and every threshold tick agreed. The maximum
overlap in 270 marble trials fell from 2.107 mm to 0.027 mm.

The sounder now has a turned case with a pierced grille and flush
fasteners. A rubber suspension joins the moving diaphragm to the rim.
Reset its phase on each recorded onset, including after a backward
seek. Checked both stock pitches, 120 and 1,280 Hz, a short pulse
and a silent control. A film samples the vibration at the frame rate.
The audio follows the actual pitch at 48 kHz. Listened to all
six details in **Behind the Grille** in both workers. Confirmed
matching picture streams and silent PCM for the unpowered case.

The roller in **The Night Porter** used to reach the switch without
power in 7 of 12 trials. The contact edge now matches the turned
profile. Preserve static balance on a level support only until
an external load acts. No drift in 480 trials on two surfaces.
All 12 powered transfers still ran. Corrected the roller contact
after the key seats, reducing sink from 3.203 mm to 0.054 mm.
The roller lands on tick 145, the switch closes and the buzzer
starts on 148 and the motor signals on 149. Rechecked Rolling
Chime in both workers, including the strike at tick 242.

The low motor used to cut 7.94 mm into a jumper. The shortest
clearance now measures 2.55 mm in that setup. Fitted matched
socket extensions for taut pairs and separated the two cable
paths by supply terminal. Longer pairs keep clear end sections
and wind their reserve on opposite sides. Checked 6,264 direct
connections again with both leads red and both ends reversed,
3,456 long-cable trials up to 12 m and 384 trials with the
265 mm crank. The leads keep their authored lengths.

Use oval windings for long cables and tip medium bows upright
before they reach the edge. Checked 23,184 more combinations
of slack, side, spacing and shaft height. A 62 mm reserve that
used to pass through the axle now clears it by 18.87 mm. The
windings in the eight long sets leave at least 7 mm of board
between the insulation and the edge. Verified paired connections
and the listed machines.
A builder can still place unrelated objects across a cable.

Checked 2,480 matched views in each of the workshop, OptiX
and Cycles, including 136 individual solver samples at the
spring, wheel, diaphragm and two roller contacts.
Over 9,652 projected poses the largest discrepancy was 0.00461 px.
The mean absolute RGB difference was 1.74 on an 8-bit scale.
The `--actuators` hardware check measures the pusher, pilot and
crank in 18 frames on both workers. The pilot lights between
frames 14 and 15 and goes out between 47 and 48. Five native
seeks matched continuous playback pixel for pixel.

Director now follows the six actions in **The Invisible Hand**
and keeps the entire crank in frame during the lift. Dropped
that film and **The Night Porter** into clean Desktop windows.
Checked both boards, all 39 preview and 192 production frames
per film, and both 77-frame Cycles editions. Reviewed all 192
OptiX and 96 Cycles frames of the half-speed cut **Daybreak**.
Listened to the workshop and Studio mixes. The remixes preserved
the encoded video with zero measured audio offset.

The 16° exposure on Daybreak revealed a Cycles timing error.
Blender combined subframe keys, shifting the roller up to 0.115 mm.
`e5fa2bd` keeps the samples distinct at all tested shutter angles.
Checked 13 settings in Blender and rerendered both affected jobs.
The maximum error fell to 0.00078 px in Daybreak and 0.00067 px
in the tambourine detail. An overlapping GPU job had timed out
on one spring detail. With one worker at a time all 38 spring
samples and both complete films passed.

All 425 archived takes retained their original samples and events.
375 shelf takes and 13 full examples compiled as films. Checked
27 additional pre-repair takes and 122 source round trips.
All 816 tests, typecheck, the build and eight browser checks in
Chrome and Edge passed.
Local comparisons under `output/catalog` include `reversal39`,
`spring39`, `grille39`, `dry39`, `landing39`, `sideways39`,
`woundexit39`, `fullbench39`, `bore39` and `rising39`
with `-before-after.jpg`.
See `index.html#the-night-porter` for the films.

### 40. Counterweighted lift and zip-line trolley

Both guided cars could lose their cargo through a solid floor at
60 Hz. At 240 Hz a marble sank 8.03 mm into the 9 mm trolley floor.
The longest run passed the rubber stop by 13.07 mm at 60 Hz. A
descending tray stretched the lift cable by 22.60 mm at 120 Hz.
The light, fully braked lift descended over seven times too fast.
Several signals came a tick after the recorded threshold crossing.

Resolve the brakes, slide limits, cable tension and landings at
the contact cadence. Subdivide fast approaches near a carriage,
including the sudden stop of a car and its passenger. Measure
residual compression on the actual stock. Keep a light load parked
until force displaces the catch. The lift and its counterweight
can coast apart from a taut line. Fit surplus rope to two rounded
bends behind the guides. Checked the arc length on the mesh and
the straight leads into both sockets.

At 60, 120, 240, 480 and 960 Hz, 100 trials stayed within
0.001 mm of the guide and stops, with less than 0.001 mm of cable
stretch. All threshold ticks matched. Also checked 1,620 landings
of loose marbles and weights, including off-centre drops from
2.38 m. No load passed through a deck. The worst measured floor
overlap was 0.041 mm or less. In 1,080 brake trials, the largest
motion while parked was 0.32 mm and the shortest released run
exceeded 5 mm. Preserved all 38 signals of The Curtain Call after
matching the valve setting to the revised transfer timing.

Cut real openings through the pulley and wheel webs. Seat each
groove against the wire along the slope normal. Match both rubber
stops to the ends of the yoke. Joined the cheeks to the floor,
fitted the lift shoes to the ruled posts and made the pointer,
stars, screw heads and bands part of their fitted surfaces. The
wheels roll with the recorded travel in either seek direction.
`ea1ab3b` stores their moving frames as one matrix per finish,
using the existing instance stream.

A pulley pulling the lift with the trolley used to stretch by
85.02 mm. Now share corrections along both slides at each substep,
including the reaction when a scale reaches its stop. Checked 90
pulley trials and 405 more with a tackle, winding drum and direct
cord. The worst extension was under 0.253 mm. Mounted the tow eye
outside the cheek and raised the travelling block clear of the
deck. Older named eyes map to the swivel on playback. Custom
coordinates and recorded data remain intact.

Reviewed 1,868 matched views per path across the workshop,
OptiX and Cycles. That includes 204 consecutive solver samples
at a hard lift landing, an arrested trolley and a station arrival.
Across 8,864 poses the largest projected error was 0.00596 px.
Mean absolute RGB difference was 1.47 out of 255. The hardware
check `--cableway` covers the wheel leaving the brake and the
descending counterweight in 20 matching frames. Five native
seeks agreed pixel for pixel with continuous playback.

**Night Mail** follows a maple ball onto the trolley, then
the pulley and lift before both cars arrive in the same shot.
Checked all 114 workshop frames, the ten Desktop board images,
46 preview and 228 production frames at 1080p60, and all 92
Cycles frames. Listened to both edits and the Studio mix. The
remix kept the Desktop video stream with zero measured offset.
Repeated 25 exports with matching poses, events, edits and PCM.

Reopened all 425 archived takes with unchanged motion and events.
383 shelf studies and 13 full examples compiled as films. Checked
20 pre-repair takes and 137 source round trips. All 827 tests,
typecheck, the build and ten Chrome and Edge checks passed.
Local comparisons under `output/catalog` include `head40`,
`slider40`, `through40`, `miss40`, `buffer40`, `rigging40`,
`slack40`, `blockfoot40`, `tail40` and `high40` with
`-before-after.jpg`. See `slow-motion40/film.mp4` for the
three paths together and `index.html#night-mail` for the films.

### 41. Drawbridge and trapdoor

The axle could wander by 4.21 mm, a short span could pass the stop by
3.88 degrees and a marble sank 10.31 mm into a 12 mm deck at 240 Hz.
At 60 Hz four fast drops went straight through. A heavily braked span
fell flat in under a second at 60 Hz but was still above 24 degrees
at 960 Hz. In the first latch sweep 125 of 165 light loads released
the catch even though their torque was below its rating.

Balance the moment about the pin. Solve the hinge brake with the load
and release the rollers after 1.6 mm of travel at the catch. Use the
half-span as the reference for the rated load. Resolve fast strikes,
pads, tilt, gravity and cable tension at the contact cadence. Measure
the approach speed before sounding an impact. Measure the actual
contact between cargo and the deck, frame, supports and work surface.
This also removed a 2.37 mm dip into the table after a bell strike.

Across 130 trials at 60, 120, 240, 480 and 960 Hz, axle drift stayed
under 0.001 mm and stop error under 0.00001 degrees. Every expected
signal landed on its crossing tick. The heavily braked span finished
between 30.973 and 31.012 degrees. Measured overlap with a deck was
under 0.027 mm. Checked 650 latch trials, 312 more within three
percent of the rated torque, and 36 nine-second holds. All released
or held as expected. Adjusted the freight brake and flow in The
Curtain Call to keep its complete chain of 38 signals, 17 notes
and final breath at 11.375 seconds.

Fitted the D-shaped knuckle, flush straps, wheels of the catch, side
buttons and rubber stops to the stock. Cut the enamel stars into both
faces, including the widest short hatch where the crest ran 32 mm
past the edge. Recessed the screws and shortened the trim to clear
them. The red buttons and green witness bands follow actual travel,
including reverse seeks and a take with no cue.

A swivel screws into the end grain when rigged. Preserve the named
tip of earlier recordings and arbitrary custom coordinates. A brass
weight could enter a pulley rim by 5.76 mm. Resolving both sides of
the pulley before loading the hinge left 0.516 mm of clearance at
the turned shoulder. Checked four direct and reeved lines at five
rates, including a seven-second run against the rim.

A travelling block mounted at the centre of a weight could kick its
own load sideways and stretch the line by 245.62 mm. In the smallest
case the block was hidden inside the brass. Fit a shank long enough
to clear the swivelling weight, apply the pull at the chosen eye and
isolate the follower from its own load. Other marbles still hit the
wheel. Stream the two wheels and clevis by their moving frames.
Across 135 drum and tackle trials and 168 more on all seven weight
anchors, the largest extension stayed below 0.251 mm, including the
case that previously stretched 740 mm.

On a tall hoist the action occupied a small corner of the image.
Start on the moving weight or winding drum, use the measured tip
travel to cut to the leaf and then show the full rope path. Follow
the lower block whether the builder hangs it from the deck or the
weight. Checked all seven camera edits and repeated each export
with identical poses, cues, views and stereo samples. The shank and
rim now have worker transform checks at both ends of a reverse seek.
See `close41`, `rising41`, `winding41` and `backwall41` for the
camera changes. Reviewed all 180 workshop frames, 180 OptiX frames
and 180 Cycles frames of the three directed films and listened to
their mixes. Verified zero offset in all six outputs. Checked 27
paired frames of `tackle-test` and `drum-test` across both edits,
with under 0.0006 px of projection error. Replayed 13 paired frames of the earlier
`tackle18.rgfilm` with under 0.00044 px of projection error.

**The Crossing** follows a marble over the span, through a falling
hatch and onto two bells. Direct from the recorded approach, release
and rebound, including the second bell under the bridge. Use the
actual ramp surface for sight lines. Checked the full marble at all
841 solver samples, all 84 workshop frames, ten Desktop board images,
42 preview frames, 210 frames of 1080p60 production output and 84
Cycles frames. Listened to both movies and the Studio mix. The latter
retains the original video stream. Measured zero audio offset.

The hardware check `--crossings` matches 25 frames, testing the
bearing gap, moving button and passing marble on both workers. Six
native seeks matched continuous playback pixel for pixel. Reviewed
2,472 matched views per path across the workshop, OptiX and Cycles.
That includes 360 consecutive samples in six close-ups at 240 Hz.
The largest projected error across 9,136 poses was 0.00136 px.
Mean absolute RGB difference was 1.37 out of 255.

Reopened all 425 archived takes without changing motion or events.
389 shelf studies and 13 full examples compiled as films. Checked
26 pre-repair takes, 34 repeated exports and 174 source round trips.
All 839 tests, typecheck, the build and 16 Chrome and Edge checks
passed. Rechecked 152 tests after adding the two hoist fixtures.
In `output/catalog`, see `crest41`, `sink41`, `tracking41`,
`echo41`, `touch41`, `sheave41`, `mount4b41` and `swivel41` with
`-before-after.jpg`. See `slow-motion41/film.mp4` for the three paths
together and `index.html#the-crossing` for the full films.

### 42. Revolving stage and theatre curtains

A loose eraser crept 30 mm outwards on a slow turn. Share the
angular momentum of a load that can stand on the platter. Release
the contact when a strike, slip or overturn exceeds the available
friction or tipping moment. Measure the actual rotation to reckon
the remaining winding. At 60, 120, 240, 480 and 960 Hz, a 640 g
eccentric load travelled one fifth of a turn on a 0.2 turn wind
and a repeat of the eraser trial showed under 0.14 mm of drift. Checked
yawed, reversed, stopped and fast cases including an ice cube and a falling
domino. In a one-minute take the smallest deck completed all 42 turns
in either direction. Its angle remained fixed over the last 20 seconds
in both recorded tracks at 60 and 240 Hz.
Cut the star, contrasting rings, dots and 24 minute marks into one
flat face. Checked signed area, winding, height and spindle alignment.

The former cord attachment could pull the line through the deck.
Seat a swivel on the named eye, retaining older attachment coordinates
and arbitrary custom anchors. Follow the top edge, wind around the
rim and pay off the underside when a weight tips inwards. Solve the
brass collar as part of the load. A grazing, wide contact also exposed
a spurious 99 mm correction. Check the separation vector before using
a scaled contact. A heavy cord could turn inside out at
the exit. Round the bend before solving for the paid length and
spread the tightest corners over adjacent rings.

A load leaving the stage could take the line all the way around its
foot in one step, adding 160 mm to the path. Another launched off
the stud. Release the covered rim contact, respect the turned
shoulder and give the stud its full sleeve. In 230 trials at the five
rates the largest extension was under 0.442 mm, including the 1–16 mm
cord sweep and loads starting both on and off the platter.
Checked every ring around the wood, bench and weight at all 22,126
poses in 46 windings. The swept centreline matched the paid or
stretched length to within 0.001 mm.

The old folds lost cloth length as the channel narrowed. Keep the outside
selvage seated, gather each fold at constant developed length, and
fit the moving bars, runners, valance, crest, tassels and finials to
the frame. Record each finish with one affine transform per frame in the
existing instance stream. Keep the cloth and trim coupled to
the same fold calculation, including backward and repeated seeks.
Stop error on the fast pull fell from 20.67 mm to under 0.001 mm.

Marbles went through one face of the curtain and through the brass
threshold. Use both faces of the moving pleats. Resolve the rail,
post and hem together with the supporting surface so a large marble
cannot be driven into the floor. Checked 70 approaches and 220 tight
passes at five rates. In the low run the 13 mm marble passes under
the closed curtain and the 22 mm marble stops. Remaining measured
penetration stayed within 0.04 mm on the rail, floor and velvet.

On The Curtain Call, the ribbon cut through the board by 45 mm and
the duck's ring entered the ice. Fit the round tow fitting, drape the
line over the guides and relieve excess travel at the loaded curtain.
Sized the ice to meet the wooden chassis. Retuned the ribbon and brake.
Measured over 0.25 mm of clearance above the guides and over 2.6 mm
between ring and ice. The full machine still produces 38 signals,
17 notes and the last breath at 11.375 seconds.

The Director measures the actual gap before revealing the performers.
For a winding cord, frame both ends from the side of the load.
If the weight leaves the stage, stay close for the fall, then cut
above the sweep and match the weight across the edit. The reverse
run lost its load behind the rim for 45 of 481 poses. In the revised
shots both fast runs kept it in sight at every tick in landscape,
square and portrait. Follow a passing marble from either side,
checking sight lines against the moving folds. Cut low on the
descent for a roll under the hem. All twelve
passages and rebounds kept the centre visible at 240 Hz. Checked
the full curtain across 162 size, rotation and aspect combinations.

**The Little Waltz** opens on a pair of rocking penguins and
cuts to the music box for a phrase of its 17 note score. The four shots
follow a full turn of the stage in 4.5 seconds. Reviewed ten Desktop
board images, all 54 preview frames and all 270 production frames
at 1080p60. Compared all 108 Cycles frames. Listened to both movies
and the Studio mix. The video stream was unchanged for the remix
and both soundtrack options measured zero delay.

The hardware check `--scenery` compares 29 frames on both workers.
It follows the hem, two scarves and the points of the moving star.
Six individual native seeks matched continuous playback pixel for
pixel. Reviewed 5,124 matched frames across 86 studies in
the workshop, Rust and Cycles. The two workers differed by a mean
of 1.61 levels per RGB channel at 320 by 180. Across 22,772 projected
poses the largest error was under 0.00144 pixels. Inspected both
slow-motion comparisons, 515 frames for the curtain and stage and
345 for the winding, from the first pull to the fall and wrap.

Reopened all 425 archived takes with unchanged motion and events.
Compiled 397 shelf studies and 13 full examples. Preserved 22 takes
from before these repairs. Repeated 86 exports with 91,745 identical
poses, 596 events, 93 shots and 33,123,784 matching soundtrack bytes.
Checked 260 source round trips and five one-minute films. All 863
tests, typecheck, production build and ten Chrome and Edge checks
passed.

In `output/catalog`, see `star42`, `bench42`, `helix42`, `gap42`,
`closed42`, `table42`, `passage42`, `tie42`, `ice42`, `bowlens42`,
`firing42`, `beyondrim42` and `sweepfall42` with `-before-after.jpg`.
Compare the three paths in `slow-motion42e/film.mp4` and
`slow-motion42d/film.mp4` or see the complete films in
`index.html#the-little-waltz`.

### 43. Clapperboard and split-flap sign

A closed clapper could open and strike of its own accord. A short
swing sometimes made no sound, while the bar could clap through a
marble. Seat the spindle, integrate the spring and load about that
pin and keep the whole blade in contact with an obstruction. The
fastest combination displaced its pivot by 2.6 mm before the repair.
Across 60 trials at each of 60, 120, 240, 480 and 960 Hz, maximum
drift was under 0.000032 mm. A 0.01 degree start gave one cue and
a closed start gave none. The eraser, marble and flap catches all
held, including the thin and heavy blades. At 240 Hz and three
intermediate samples per tick, penetration stayed below 0.027 mm.

Round the heel inside a pair of brass cheeks. Match both rows of
chevrons across the closed rails. Fit the swivel to the side facing
the attached line and use that same point for leverage. On the way
down, a red cord passed 3.65 mm into a magnet and another entered
a turned weight by 6.29 mm. Lead the line around the brass shoulder
and ease the bend at the exit. Inspected both ends in 1,394 poses
and checked 1 to 16 mm cords in both directions. The loaded runs
kept clear of the barrel and knob. Also tested a pulley and drum.

Cut the type from original outlines. Check the counters, normals,
both faces and the split through all 26 capitals, ten digits, space,
star and punctuation. Fit a single horizontal stroke to one card
so the dash does not read as an equals sign. Add axle collars,
stationary backings and seven separately pivoted blades. The sign
used to report impacts against itself. Release the next card at a
quarter turn and cue both soundtracks at the stop. A battery with
0.21 J delivered three clicks. Reverse polarity delivered none.
A post at the fourth card gave six and withheld completion. Recognise
a stop seated on the fixed footplate, but flag a gap or a floating
plate. Route both leads below the sweep. The first flap cut through
the jumpers on a rotated sign. The new route kept over 29 mm clear.

The Director now faces the word and waits for the clap. Tested
1,176 placements, rotations, proportions and aspect ratios. The
original framing clipped 33 signs. The final minimum margin exceeded
8% on the signs and 7% on the slates. The rear cabinets, skirting and
bench stood on usable floorboards. Set them in a shallow aisle
outside the floor and open only the near walls for the whole shot.
Remove the hidden legs' shadows too. In a static rear shot, a change
of 3.20 RGB levels after the cut in Cycles fell below 0.02. The
`--gallery` check covers four views in both workers and four exact
native seeks. The `--titles` check covers 27 matched frames and six
exact seeks including the strike, the tow and the flipping word.

In **Opening Night**, a falling clapper tows a magnet, closes the reed
and changes READY to ACTION! Reviewed all ten Desktop board images,
46 preview frames, 228 production frames at 1080p60 and 114 frames
in both the workshop and Cycles. Listened to the workshop and Studio
mixes. Both measured zero delay and the remix retained the video
stream byte for byte. Checked the full Curtain Call chain again with
the new joints. The candle goes out at 11.375 seconds.

Reviewed 3,741 matched frames in the workshop and both workers,
including 849 close views sampled through fast transitions. The
workers differed by a mean of 1.35 levels per RGB channel at 320 by
180. Maximum error over 34,578 projected poses was below 0.00103
pixels. Reopened 425 archived takes with unchanged motion and events,
compiled 403 shelf recordings and 13 full examples, checked 321
source round trips and preserved 40 older studies. Repeated 60
exports with 128,190 identical poses, 110 events, 64 shots and
22,581,840 matching soundtrack bytes. The 878 tests, typecheck,
production build and twelve Chrome and Edge checks passed. Also
ran 60 native library tests, six geometry checks and 32 Studio tests.

In `output/catalog`, see `openpivot43`, `through-the-marble43`,
`squeeze43`, `unbury43`, `wire-swing43`, `single-dash43`,
`read43`, `bench43`, `footshadowblender43` and `relight43` with
`-before-after.jpg`. Compare the three paths in `slow-motion43a/film.mp4`
and `slow-motion43b/film.mp4` or watch `index.html#opening-night`.

### 44. Steerable spotlight and mirrored disco ball

The lamp could point straight through its own post. Move the mast
behind the yoke and support the barrel on a pair of turned trunnions.
Give the louvres and brass bezel separate clearances and join the
wires to the low board. Cast the same stepped lens from both sides,
with a solid fan of faces at the optical axis. Degenerate triangles
there left a black hole and radial streak in Cycles. Split the reflector
into three rings. Record each ring's response to the same circuit as
the beam. The fractional gain in `rg-scene/6` preserves their differences
at full current. Earlier films and the older lamp binding still play.

Match the cone and penumbra to the workshop and apply the finite
throw in Cycles. On white cards the two workers now give the same
half-brightness radii at 7, 27 and 67 degrees. At 2.1 m the old Cycles
beam added seven RGB levels beyond its reach. The residual was under
0.06 levels. Tested shadow, dimmer, polarity, low battery, burnout
and seven post heights. `--spotlight` checks both workers through the
last dim tick and compares six separate OptiX seeks. The workshop
used to go black with six spots. Keep all beams but budget shadow
maps for the first four lit spots in the live viewport. Tested up to
18 on WebGPU and WebGL. Both film workers trace every shadow.

Two heavy supply leads could cross the yoke or kink into their own
windings. Measure the path after routing, including bends, coil pitch,
plug exits and raised adapters. Verified 5,184 straight arrangements,
7,344 angled ones and 3,200 additional coil lengths. In the last set,
even the tightest nonadjacent turns cleared by 0.043 mm. Checked
the insulation from the board to the lamp, including a 12 m pair.

The mirror ball lost speed even with its brake off. Integrate the
specified drag once about a fixed bearing. Keep contact impulses
and fire the travel cue on the first crossing. With no drag a 178 rpm
ball held speed in both directions. Checked 60 through 960 Hz,
including a minute at full speed. Separate the rotating cap from
the post. Cut 695 flat, bevelled mirrors in 21 staggered bands and use
the same glass faces and backing for contact. A glancing marble can
start, brake or reverse the axle. Measured the distance to the tiles
and backing at twelve subdivisions per tick in all eight ramp studies.
The smallest gap remained above 0.025 mm.

In **Silver Lining**, the marble hits the mirrors at 0.775 s, then
the pressure key at 0.996 s. Both lamps switch on at 1.004 s. Keep
the key's leading edge in place but turn its sockets away from the
marble. The closest lead now clears the glass by 14.4 mm. Check the
incoming ball, cuffs and reflections at three aspect ratios. The film
runs at half speed.

In **The Curtain Call**, the light comes on at 7.633 s but the
velvet still blocks it. Traced seven rays to the wick as the curtain
opened. The centre cleared at 10.667 s and all seven by 10.838 s.
The earlier cut lost the last ice cube. Frame the bellows and candle
together for the impact, then follow the smoke. The full machine
has 62 parts, 28 moving tracks and 76 events in 13 seconds. The
whistle and the candle respond at 11.375 s.

Inspected 79 workshop and two-worker studies, including 3,260 paired
frames. The mean RGB difference was 1.71 levels in 255 and the worst
frame averaged 5.11 or less. Checked 24,852 projected poses within
0.00104 px. The six slow-motion comparisons cover 258 frames at a
tenth of real speed. Repeated the 63 exports, including their 131,519
poses, 448 events, 91 shots and 22,368,000 PCM bytes. Only simulation
timing metadata was excluded.

The inventory and film reader now require all 130 kinds. Exercise the
complete set of 14 built-in machines in the regular test suite. Opened
all 425 archived takes from the original workshop, one for each of the
411 stock combinations and one for each example. Kept all 1,038 tracks
and 1,821 events, including the electrical and water traces. Another
385 inputs matched after round trips, including sampled scene streams
and the unmodified Midnight recording.

During the full-duration check, four motion cues were using preview
poses even when playback had the solver track. Use the same poses for
the moving sounds and the displayed parts. In a quarter-speed export,
the first two clicks had been 33 and 50 ms late. Replaying all
9,984,000 bytes of the corrected stereo mix matched the saved 240 Hz
track exactly. The change affects fresh mixes of **The Clockmaker**
and **The Curtain Call**. Existing films retain their embedded audio.

Dropped both films into Desktop. Inspected both ten-frame boards,
all 216 preview frames, the 780 and 300 production frames at 1080p60,
and all 462 Cycles frames at 720p. Listened to the embedded sound and
both Studio mixes. The first screenings retain their original cues.
Checked encoded audio at zero measured offset. Matched both Studio
editions to the Desktop video streams. The hardware drop, 36 Desktop
tests, 60 native library tests and 20 Chrome and Edge runs passed.
All 910 automated tests in 95 files passed.

### 45. Final catalog and recording verification

The inventory check enforces exact agreement between the model, workshop,
film reader and all 130 accepted rows above. Compiled 1,350 cases at
control limits and joint extremes. Repeated the 14 built-in exports and
compared their saved tracks, cues, Director shots and stereo mixes.
Recreating the audio from each saved film matched the original PCM.
The example screenings are documented in the batches above.

**Shelf and surface checks.** Inspected front and reverse views of all
411 preset and finish combinations in the workshop, Rust/OptiX and Cycles.
The 46 grouped recordings in `shelf-public` gave 822 matched views per
path. Mean absolute difference between the two workers was 1.56 levels
per 8-bit RGB channel at 320 × 180. Inspected both sides of the comparison
at the normal f/5.6 and at f/48 for the smallest details. The optional
aperture leaves the saved shot and exposure intact. Rechecked the
workshop images after seating the test pieces at their mounting heights
and adjusting the chime and ladder views. The 69 changed images are in
`mounted-changes-0.jpg` and `mounted-changes-36.jpg`.

Coin rims showed broken highlights where a turned section repeated a
profile point. Removed the zero-area faces and kept the texture seams.
Matched the doorstop crown to a spherical section. Kept the sides of
thin water sheets separate at sharp corners and corrected the ends of
the changing wet surface. Checked 26,020,968 visible corners in 4,698
Cycles meshes against the workshop normals. The largest unit vector
difference was 0.011. Checked another 1,236,336 visible corners during
water transfers. The largest difference was below 0.001. See
`sharp45a-027-2-blender-before-after.jpg`,
`sharp45door-003-4-blender-before-after.jpg` and
`valve45-before-after.jpg`. Rechecked the workshop cards for all 411
choices and all 12 collection covers.

**Spring scale.** A solid collision disc blocked the visible hanging
eye. Use the same 72-sided turned section for drawing and contact,
with a separate neck and segmented clearance test in the editor.
A nearby marble that can fit through the eye triggers smaller simulation
steps. Checked nine pin placements and 27 rejections at three sizes
and three angles. Tested 16–22 mm marbles at three angles. Each came
to rest against the inside of the ring after one impact. The five
automated size checks allow a 0.04 mm tolerance. Inspected 108 frames
per path across `freeEye45`, `onPin45` and `insideEye45`. All 432 pose
comparisons passed within 0.0013 pixels. See `bail45-before.log` for the
original placement failure and `scale45-ring-pin.jpg` for the same eye
empty and mounted.

**Original recording.** Dropped the file at the top of this report into
the Windows Desktop build. Verified and inspected all 10 storyboard
images, 56 preview frames and 276 production frames. Its 11 parts,
17 tracks, 18 signals, 20 impacts and 4.600 s of motion are unchanged.
The file contains no soundtrack. The Studio soundtrack in
`midnight-studio-final/film.mp4` uses the recorded events, with zero
measured offset and the identical encoded 1080p60 video. A separate
directed export with the workshop mix, `midnight-recorded45.rgfilm`,
preserved the entire original take.

Simulating the same design with the final solver gives 18 ordered
signals and 18 impacts at 240 Hz. The earlier 21-impact Director export
in batch 3 remains a historical screening. The input file still has
20 impacts. Sampled each current playback at 960 Hz, including
intermediate positions. Checked 48,105 passenger vertices against the
deck and lid. The original bow reached 39.16° with at least 7.08 mm
above the deck and 2.28 mm to the lid. The new bow reached 35.36°
with 7.30 mm and 2.15 mm respectively. The pivot stayed in its
sleeve and cord length error stayed below 0.00026 mm.

Inspected 583 frames per path across eight close-up sequences from the
240 Hz recording. They cover the tow line, penguin, curve, latch,
lid and spring, bow, ladder and pivot. Each sequence uses consecutive
solver poses. In the local catalog see `towline45`, `keel45`, `curve45`,
`catch45`, `risetoy45`, `greeting45`, `cascade45` and `smile45` with
`-f-workshop`, `-f-rust` and `-f-blender` suffixes. The 19,822 projected
poses agreed within 0.0011 pixels.

**Compatibility.** Verified all four hosted viewing copies on a local
server. Saving an opened take reproduced the original pose bytes and
events without running physics. Independently opening a design twice
gave matching fresh runs. Around the Corner has 112 archived events
versus 111 today. The archived design of The Curtain Call has 84 versus
100 today. Measured fresh bell and candle timings in the browser,
including the difference between delayed and absent striker contact.
Verified the static build's 300-frame 1080p60 export with stereo sound.

**Final test results.** All 1,057 tests in 99 files passed, followed by
a separate check of the completed inventory. All 112 browser cases
passed across Chrome and Edge. Type checking, both production builds,
60 native library tests and 13 Cycles shutter checks passed. The native
library run excluded ten opt-in tests. The Desktop hardware test above
ran separately. Across 16 saved Desktop production jobs, 55 distinct
kinds appear in those end-to-end runs. The whole inventory was screened
through the two workers. Desktop uses the same scene compiler.

**Scope and limits.** The preset checks cover the full menu. The limit
tests exercise each control and representative combinations. They do
not enumerate every possible authored machine. Deformation is sampled
at the centre of exposure. A slack cord reconstructs its shape from its
ends and paid length, without a recorded collision history for arbitrary
obstacles. See [the format and recording limits](FORMAT.md).

The quarter-speed 52 s fixture exported and its soundtrack matched a
second mix. The full hardware stress run of that fixture and a second
complete hardware screening of all 14 examples were outside the closing
pass. Earlier parallel GPU checks encountered CUDA errors 719 and 702.
The affected jobs passed in isolation. The cause was not established.
No generated review media belongs in the source checkout's commits.
