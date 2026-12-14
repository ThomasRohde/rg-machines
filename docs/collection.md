# The machine collection

Open the project menu at the top left. Choose **Machine collection**, then **Open machine** to edit the example, or **Parts kit** to borrow its ingredients. A direct link opens another tab. The workshop offers to save a changed draft before replacing it. The eight everyday shelf buttons are always available.

**Run** simulates the current design. **Watch** reuses its recorded take. In **Run diagnostics**, select an action to seek to its cause. Try **0.25×** to see a fast handoff, or choose **Wide** for an uninterrupted view. A take includes the design, recorded poses and action times, so it travels with the motion and sound.

**Design or take?** Open a design to recalculate the sequence with the current physics. Open a take to see the exact motion and contacts you saved. For example, the theatre release restored collisions on the rain gutter bed and the foot of Jacob’s ladder. Rerunning One Last Drop and Midnight in the Toy Shop preserves their cue times, with small differences in motion at those surfaces.

## Attaching two parts

Select a rubber band and choose **Attach ends**, or open its inspector. Choose different objects for A and B. Pick a moving point or a fixed base point. The brass beads show the two attachments. Open **Local point** to edit millimetres measured from that body's origin. A point on a wheel rotates with it.

The preview shows the span. Shorten the rest length to pull, or lengthen it to let the band go slack. **Apply ends** saves the edit. **Escape** or **Cancel** restores the original connection. Moving an attached object carries its point along. Select the objects and their band together before duplicating. Copies retain internal connections. Unselected partners stay behind and the corresponding ends come loose. Deleting a partner releases its end. Undo restores the whole connection.

## 01 · [Make a Wish](https://thomasrohde.github.io/rg-machines/#example=wish)

A marble rolls down a wooden trestle into a **tipping cup**. A **rubber band** connects the back of the cup to the top of the **squeeze bellows**. The off-centre landing tips the cup and stretches the loop. The brass nozzle points along local +X. A puff turns the **paper pinwheel** and puts out the **birthday candle**. The wheel's pin taps the striped **confetti cannon**, a stage effect that plays a soft pop and releases drifting paper.

* Move the candle 120 mm in Z and run again. The wick misses the puff. Move it back and set the band's rest length to 260 mm. Now only the cup tips.
* Try a **party blower** in the puff. Its paper tongue unfolds and plays a rising note. Tap the **pop-up flag** with a falling marble to release its spring.
* Pull the **sliding bolt** along its guides with an elastic. Attach the other end to a falling load. Roll a **thread spool** on a straight ramp with enough clearance for both rims.

### How the model works

The cup has a limited hinge and a torsion spring. The bellows use a guided plate with a preloaded return spring. A spring and damper act at the band's two moving points only under tension. To keep very light loads stable, the force is capped at 12 N and the impulse at 1.5 times the lighter moving mass per second of velocity change. The loop itself has no rigid collisions.

Plate speed and outlet area determine a bounded air speed. The jet spreads, rises slightly and weakens off axis over a maximum 1.1 m range. Wind at the wick is compared to its snuff setting. Wind relative to the vanes exerts a torque. This is a local air model without room-scale turbulence. The fluttering flame, smoke, paper tongue and confetti are visual details reconstructed from the take. They cannot trip another mechanism. The pin, flag and sliding bolt have physical colliders. The flag's spring releases on impact.

## 02 · [The Great Pencil Escape](https://thomasrohde.github.io/rg-machines/#example=pencil)

A **coin** rolls on edge down an open **hardback book**. Its weight depresses a **clothespin** and releases the **hexagonal pencil**. A second book supplies a steeper run. The pencil lands inside a **hinged pencil case**, hits a **rubber eraser** and comes to rest under the closing lid.

* Move the coin away to leave the clip closed. Remove the eraser to give the pencil more room to travel.
* Try steering the coin with a **folding ruler**. Its moving leaf swings about the brass joint. A **roll of tape** is hollow, so a small marble can pass right through the ring.
* Drop a weight onto the **stapler** or the button of a **retractable pen**. The first returns, the second clicks into a detent. Reset the run to reset the button.

The coin has a narrow rounded rim and a small resistance to rolling. Three rectangular prisms aligned at 60° describe the pencil's six flats. Twenty-eight short sections leave the centre of the tape open. The book has one rigid page surface. Covers and printed diagrams are details. Like other structural parts, a book can be secured along a single edge. The clip, stapler and case use limited hinges. A physical impact low inside the case releases the lid's catch. The case uses gravity and a spring to close. None of the desk objects consumes paper or staples.

## 03 · [The Impossible Turn](https://thomasrohde.github.io/rg-machines/#example=turns)

The red marble reaches the crown of the **vertical loop** just ahead of the blue. They wind down the **spiral chute** and fall through the **transparent drop tube**. The first takes the right exit and releases the spring on a **track switch**. The second runs left to the chime. Remove the red marble and listen for the change.

* Set Start height on the loop to 850 mm. Both exact starts move with it. Run again and select **Lost contact** in Run diagnostics to see where each rider leaves the track. A marble nudged by hand keeps its own position.
* Select a **banked corner**, loop, spiral or **half-pipe**. Choose **Place marble at start**. Tune the drop, banking or descent per turn and compare the exits.
* Drop the marble through a **conical funnel**. A ball wider than the outlet can lodge there. Compare a free drop with a trip between the staggered pins of the **slalom pegboard**.
* Put a short straight ramp just above the top tread of a **marble staircase**. A gap of a few millimetres can change which steps it skips. Try running a marble through the **one-way flap** in both directions.

The curved guides use a continuous triangulated running surface with side walls. Placement uses small boxes along the same curves. Rims, scale marks and brackets are details. Gravity and collisions determine the route. The loop records a loss of contact when the centre moves inside its expected rolling radius by more than 12% of the ball radius or 1.6 mm, whichever is larger. The switch senses a passing marble at its right-hand trip. Rewind to reset the catch.

The clothespin now has two timber ends joined by brass plates. Its spring turns with the recorded angle of the jaw. As with other hinges the steel wire and fasteners are part of the hub's collision envelope.

## 04 · [High Wire](https://thomasrohde.github.io/rg-machines/#example=wire)

The first 44 mm of slack let the **hanging basket** drop. A brass weight lands beside the handle. The loaded basket lifts a gate via a **pulley**, the marble crosses the gap on a **trampoline** and the **twanging doorstop** bends under the blow.

* Set Basket load to 10 g to block the jump. Compare 78 g and 192 g at quarter speed. The heavier load lifts the gate earlier. Remove the mat to see why the landing needs a bounce.
* In the inspector, choose the two parts and their attachment points. The span includes the wrap around each wheel. **Take up slack** previews the exact current path length. Apply or cancel before changing selection. Keep the hanging segments close to vertical and leave clearance for each load.
* A **slack cord** limits separation. A **block and tackle** splits the supporting force between two strands. Pull A down 100 mm to raise B about 50 mm. The small travelling wheel follows the load at B. A **winding drum** uses one hook. Increase prewind to reel in a heavier load.
* Tie a cord between a weight and the hook of a **spring scale**. Adjust the cord until the weight hangs clear of the bench. The dial shows spring force in newtons. The hook is tared. A **retracting tape measure** offers a horizontal moving tab. Tie a cord to the tab, or place a stop in the return path.
* Press down a **compression spring** with Initial compression. Place a weight on it to begin a run. Audition the bounce, twang and retraction sounds in Parts.

The cable solver applies tension along the path at each eyelet. It allows a small length error to avoid an abrupt stop and limits tension to 60 N. The line and travelling wheel have negligible mass and no collision surface. Hanging slack is drawn as a bow. The winding drum has inertia, a constant winding radius and a finite spring preload. The mat and spring plates use vertical guides with gravity compensation. The model limits the stiffness of very light moving plates for stability. Doorstop motion uses a torsion spring and a flexible visual coil. The audible tone follows the mass and stiffness of the tip.

## 05 · [Breakfast Is Served](https://thomasrohde.github.io/rg-machines/#example=breakfast)

Turn Snap on, select a pop-up toaster and add a slice. Drop an ice cube into a hanging ladle or a ceramic mug. A rolling pin can hang across two narrow rails by the handles, so moving just one support can release it. Try a thick slice or the tiny quail egg.

The carriage rises against the combined weight of the bread and carrier. Its stop has no grip on the bread. Change the spring from 68 to 20 N/m in this example. The spoon still swings and the egg stays on the board. The mug reports an object inside its walls. You hear the impact itself. The mug, ladle and lid all have different resonant modes, also available on the speaker in Parts.

The egg uses the same tapered outline for its turned shell and a sampled convex hull. Rotate it across a board and try taper 0. Placement uses a conservative enclosing box. Toast uses two joined blocks under its rounded crust. Ice uses rounded corners and the lower friction of the contacting pair. Neither changes shape or temperature. The lid's shallow underside is approximated with solid discs. The ladle and mug have hollow compound collisions. The whisk's wire loops turn on a bearing, and the salad spinner carries loose objects on its fins. Their finite wound springs unwind through one-way clutches. The spinner's slats form a continuous collision wall.

## [The Clockmaker](https://thomasrohde.github.io/rg-machines/#example=clock)

Watch the gaps between four deliveries lengthen. The key on the left unwinds a spring, a heavy rim evens out the pull and an 18-to-24 tooth pair drives a right-angle pair. A pin advances the red star one pocket at a time. The column rests on a solid floor. One marble rides a moving pocket to the only gap in that floor. A free axle or a disengaged pair leaves the mug empty. Reduce **Prewind** to 2 turns for a single delivery.

To make a train, select the receiving mechanism. Pick its source under **Drive from**, check the shaft and ratio, then **Apply shaft**. Escape cancels the preview. Negative prewind reverses rotation. Each input accepts one output. Branches share load and loops are rejected. Duplicate a group to keep internal connections. External ends come loose on a copy or when the source is removed. Undo restores them. Use Snap to fit the first marble to the Geneva drive. Stack matching marbles above it with a little clearance.

Try a cam for a periodic lift, a rack for a finite stroke, or a crank for a return stroke. Drive a ratchet backwards and lift its pawl. Shorten the escapement pendulum to bring the ticks closer together. A flywheel can also start by hand with no motor.

The solver projects impulses onto shaft axes at 240 Hz. Off-axis shafts act like ideal couplings. Route them clear of other parts as the connecting rods carry power without collision checks. Teeth, pallets and the indexing pin use angular constraints with smooth wheel contact envelopes. The cam actually lifts its follower by contact. The flywheel uses annular inertia. The motor has finite winding, a viscous governor and bounded torque. A pallet transfers part of the escaping tooth's energy to a gravity pendulum. The barrel indicator and shaft details are reconstructed from recorded poses. No step creates or teleports a marble.

## [A Gust of Wind](https://thomasrohde.github.io/rg-machines/#example=wind)

Run the fan and watch the slats rotate. At 62° the reed sings and the breeze fills the sail. The cart takes up the slack in a tow line, pulling a sliding bolt through the loop above a little parachute. A parcel lands on a chime bar. Try the same design with the shutter straight through at 90°, closed at 0°, with a furled sail, or with a nearly flat battery.

Aim the fan along its local X axis and put a shutter across the centre of its stream. Try the weather vane sideways or aim the hoop of a windsock into the breeze. Put a ping-pong ball and a glass marble in the flow at the same height. Add a cord to the balloon knot, compare gas densities, or take the glider to a high shelf in Room. The cart has two independent rolling axles. Its wide rounded tyres have spherical contact patches.

Air is a spreading jet with a bounded reach. The fan pays for torque from a finite charge, and its actual rotor speed sets air speed. Each shutter in the path can intercept and steer the core of a jet. The strongest jet at each sample wins. A shutter can block the bellows too. There is no general room air simulation or turbulence behind arbitrary objects. The whistle plays one attack when the flow first crosses its threshold.

The hollow ball uses thin-shell inertia and quadratic drag. The gas adds mass and the displaced air adds lift. The windsock pivots in one plane. The paper wings use a trimmed lift and drag approximation. The sail and vented canopy sample the relative airflow and apply a load above the centre of mass. They keep their cut shape. The canopy has a stepped contact envelope and the suspension lines are visual. The hanging loop, package, bolt, wheels and bar make physical contact.

## [The Kitchen Orchestra](https://thomasrohde.github.io/rg-machines/#example=music)

In Parts, search for **make music** and use the speaker in the detail view to try each voice. A marble on the short ramp plays the snare, sets the tambourine jingling and clips the rim of the open bowl. The other crosses five kalimba tines and depresses the red button on the music box. Look for the swinging gong behind it. The tune ends with four pins in line. Select any note in Run diagnostics to see the instant it sounded.

Shorten Melody ramp from 411 to 364 mm for an earlier beat. Try 352 mm to hear the percussion without the box. Remove the kalimba or set Prewind to zero and listen again. Set Start to 0 for an immediate solo. Governor changes the speed and Root transposes the phrase. Try a pendulum against the open triangle, bounce a ball off the cymbal rim, press the upper castanet shell shut or drop a maraca.

The snare uses a sprung piston for its head. Claps, jolts at the pivots, returning tines, impacts and the rattle of loose pieces produce the notes. Each shaker tracks a representative sliding mass with limited travel. The music box has a spring budget in turns, a governor and a small loss per pluck. The pins are angular contacts on the rotating cylinder. Each crosses the comb at its own angle. The outside of the barrel uses a smooth collision envelope. The key, comb deflections and individual jingles illustrate the recorded motion. The instrument voices use decaying partials and seeded noise. These are tuned approximations of the resonances.

## [One Last Drop](https://thomasrohde.github.io/rg-machines/#example=water)

The upper tank holds 1,416 mL. Water runs through a stopcock, drives one side of the wheel and travels down the gutter. In the lower tank, a cork lifts the end of the lever. A marble rings a chime. Turn Opening down to 25% to make it wait. Close the valve to keep the cork dry. Open Run diagnostics to compare retained water with spills. The figures are rounded to the nearest millilitre.

Build a water path from the top down. With Snap on, select a raised outlet before adding a receiver. The inspector identifies the open vessel underneath. Move a receiver out from under the stream to miss it. Aim for the opposite side of the wheel to reverse it. Set Max flow on a header tank to zero to make a basin. Select the basin to add a cork, siphon or screw. Set the fill high enough to cover the intake. The primed siphon needs a lower exit. The screw needs more than three turns to deliver the first pocket. Put a sponge above a grate and compare a dry pad with a wet one. Leave space behind the spring-loaded watering can as it tilts.

The solver conserves a finite volume in cubic metres. It tracks transfers, amounts in transit, spills, sponge absorption and drainage. A falling stream acts on the wheel through its relative momentum. Sloping runs use a travel delay. A tank uses head-dependent outflow and a free surface that includes the displaced volume of an upright cylindrical cork. The can pivots at a fixed rose. Its discharge uses a tilted free-surface estimate. The screw moves discrete pockets according to shaft rotation. The siphon assumes a full downhill tube until air reaches the intake.

The model routes vertical streams between the named water parts. Ordinary solids do not redirect them. Once water misses, spills over a rim or drains, it leaves the system. There are no puddles, waves or collisions between individual droplets. Tanks have rigid walls. Loose objects other than the cork do not displace water. The recording stores level and flow samples at 15 Hz alongside normal rigid-body poses and the final balance. The player reconstructs jets, bubbles and splashes from those samples.

## [Midnight in the Toy Shop](https://thomasrohde.github.io/rg-machines/#example=toy)

The engine winds down over two curves. A cord tows a duck whose rear wheels turn off centre. The buffer rocks a weighted penguin, then presses the button of a jack-in-the-box. Its lid pulls a second cord and the first tile of Jacob’s ladder tips. Six wooden tiles tumble in succession. Give the engine only three turns to stop on the railway. Alternatively lengthen the lid cord to 377 mm. This time Jack takes his bow, but the tiles stay up.

With Snap on, select a railway and add the next piece. Straight and curved sections share a gauge and meet on a common tangent. Positive Bend turns left from the driver’s seat. Add the locomotive to a selected section to seat it. Aim for generous curves, especially on fast or heavily loaded trains. Connect a cord between Coupling and Tow ring. Compare the duck with Axle offset at 0 and 3.3 mm. The duck rolls on the table too.

Each wheelset rotates on an axle attached to a moving chassis. Tyres have rounded contact patches approximated by spheres. While seated on the rails, lateral flange forces resist slip. Only the locomotive has a motor. It applies torque to both axles and an opposite reaction to the frame, counts rotations against the prewind and brakes as it runs down. It cannot drive through a missing track section. The track pieces stay independent after snapping.

On the shelf, try a slow top and a fast one, the horse with a bridle cord, an unweighted penguin or the five suspended balls of Newton’s cradle. The yo-yo models a taut string wrapped around a fixed-radius axle. At full extension the axle starts to wind the string the other way with a configurable energy loss. The box releases on measured button travel. Its lid must clear before the spring can lift the figure. The ladder is a framed version of the ribbon toy. The tiles swing on fixed pins, with a tension-only coupling that reverses each turn. The ribbon slack controls how far a tile has to swing before pulling its neighbour.

## [The Invisible Hand](https://thomasrohde.github.io/rg-machines/#example=power)

A falling magnet closes the first reed switch. An electromagnet keeps the contacts together after the bar has gone by. The lamp glows as a geared motor hauls another bar past a second reed, briefly sounding the buzzer. Once the pack empties the load falls back. Pause, open **Run diagnostics** and slide the circuit meter along the recording. At 2.2 seconds the battery supplies no current. Select the motor and look for the negative current as the descending weight turns the crank.

Try setting **Field per amp** to zero on the electromagnet. The bulb flashes, then the first reed opens before the cord goes taut. Set **Stored energy** to 2 J instead and the motor stops before the load reaches the second switch. Changing the lead connections can stop only the buzzer or turn the whole crank the other way.

To wire your own machine, place a battery pack, lamp and two flexible leads. Use **Wire terminals** in the inspector. Connect A on the battery to A on the lamp, then B to B with the second lead. Use **Fit with slack** to reach across a wider gap. Loose ends and leads too short to span the gap stay open. Share a terminal to branch the circuit. Insert a pressure pad in either return and put a weight on its sprung cap, or try a solenoid to push a piece out of the way. A motor can drive a clockwork shaft or lift a cord on its crank pin.

The virtual circuit solves resistive DC networks at the same 240 Hz as the mechanics. Each island has a separate reference. Lead resistance grows with length, the pack has internal resistance and stored energy is bounded. An exhausted pack disconnects within the step. The motor couples current, torque and back EMF. The coil supplies a field proportional to signed current, and a reed releases below 72% of its closing threshold. The magnetic model uses softened pairs of poles and a bounded attraction for nearby steel marbles, rollers, weights, coins and bolts. The supplied strength is a model scale. Inductance, heating and battery recharging are omitted.

The wire curves and current markers are visual. A wire has no collision or pulling force. Use a cord for a mechanical link. The lamp shows local filament glow proportional to electrical power. A recording carries changes of current, voltage and output at 30 Hz, with switch and on/off edges at individual physics ticks. The buzzer sounds only in the recorded intervals above its voltage threshold.

## [The Curtain Call](https://thomasrohde.github.io/rg-machines/#example=curtain)

One marble starts the whole room. Follow it down a book into a brass funnel. The marble trips a trapdoor and lands in a zip-line trolley. At the bottom the car starts a 17-note music box and presses a switch. A battery drives gears, a rack and a pulley to tip a watering can. In the tank, a cork carries a magnet up to a reed switch. A second battery now lights the stage, flips the message and draws the curtains. A cord from the moving curtain tows a toy duck. It pushes an ice cube off the end of a board onto the bellows. A whistle sounds as the candle goes out.

Choose **Wide** for the whole trip or **Director** to ride with the trolley. Try a few changes and use **Undo** between runs.

- Select **Split-flap sign** in the inspector. Type up to seven characters in **Message**. Connect A to positive. Watch for the seven clicks as the cards turn from READY.
- Empty the watering can. The music plays but the curtains stay closed.
- Delete the ice cube. The message appears and the duck rolls up, but there's nothing to squeeze the bellows.
- Rotate the spotlight stand to pan. Use **Aim down** and **Beam width** to pick out a different part. The beam and the lamp setting affect the picture. The puff at the wick is what puts the flame out.

### Staging another show

Balance the **Counterweighted lift** by matching the car and counterweight masses. Put the car halfway up so either side can win. The sheave model applies tension to both ends of a fixed length of line, including contact loads on the car. It neglects the pulley's inertia. A **Drawbridge** lowers onto a stop under gravity and spring torque. A **Trapdoor** carries a rated load at its centre until its latch gives way. The **Zip-line trolley** follows a straight, taut cable. A hard landing can overcome its brake even with a small payload.

On the standard lift set **Car height** to 50%. The 134 g counterweight balances the 92 g car plus 42 g of cargo. Centre a 24 g weight just above the platform at Y = 248.3 mm. Run, then change the payload to 82 g and see which way the lift travels.

Give the **Revolving stage** a number of turns and a signed governor speed. The drive has a torque limit. Try placing an eraser 80 mm off centre and 65.2 mm above the floor on a standard stage. Friction carries it around. A **Mirrored disco ball** starts with angular momentum and slows under drag. The mirrors show the workshop environment. The **Clapperboard** snaps at a physical stop. Try a zero start angle to keep it quiet.

The **Theatre curtains** have two motor-driven leading bars with stops. Their folds follow the bars visually. Only the bars and frame carry loads. The **Split-flap sign** has seven separate hinge bodies. Each flap releases the next after a quarter turn. The sign and curtains use the same recorded circuit as the **Steerable spotlight**. Replay reads light output from that recording and the clicks from the measured flap angles. There is no separate animation timer for the reveal.
