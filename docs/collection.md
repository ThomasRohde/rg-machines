# The machine collection

Open the project menu at the top left. Choose **Machine collection**, then **Open machine** to edit the example, or **Parts kit** to borrow its ingredients. A direct link opens another tab. The workshop offers to save a changed draft before replacing it. The eight everyday shelf buttons are always available.

**Run** simulates the current design. **Watch** reuses its recorded take. In **Run diagnostics**, select an action to seek to its cause. Try **0.25×** to see a fast handoff, or choose **Wide** for an uninterrupted view. A take includes the design, recorded poses and action times, so it travels with the motion and sound.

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
