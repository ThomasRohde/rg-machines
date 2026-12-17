# Gadget coverage

The workshop has 130 kinds, 130 families and 189 presets. These give 411 shelf choices and 540 supported preset and finish combinations including the additional finishes in parentheses.

Use `rg_describe_part` with the family and variant to fetch units, ranges, defaults, snap rules, behavior and signals. The default variant is bold. Values and settings go in separate objects. Additional fields belong directly on each part. Every part also supports a name, pose and material. Anchors are counted on the template. Recheck a placed part after changing its dimensions or connections.

[Tool reference](reference.md) · [Round-trip coverage test](../../tests/webmcp-coverage.test.ts) · [Guide](../webmcp.md)

| Kind | Family · variant | Finishes | Values | Settings | Extra fields | Motion · mounting | Ends or terminals | Anchors |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: |
| `marble` | `marble` · `small` | maple, (walnut), (ivory), (brass), steel, glass, (rubber), red | `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `marble` | `marble` · **`classic`** | maple, (walnut), (ivory), (brass), steel, glass, (rubber), red | `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `marble` | `marble` · `large` | maple, (walnut), (ivory), (brass), steel, glass, (rubber), red | `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `ramp` | `ramp` · `straight` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `height`, `width`, `friction`, `bounce` | — | `profile` | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `ramp` | `ramp` · **`curve`** | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `height`, `bend`, `width`, `friction`, `bounce` | — | `profile` | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `ramp` | `ramp` · `switchback` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `height`, `bend`, `width`, `friction`, `bounce` | — | `profile` | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `domino` | `domino` · `single` | maple, walnut, ivory, (brass), (steel), (glass), (rubber), red | `count`, `spacing`, `height`, `width`, `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 1 |
| `domino` | `domino` · **`row`** | maple, walnut, ivory, (brass), (steel), (glass), (rubber), red | `count`, `spacing`, `height`, `width`, `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 8 |
| `domino` | `domino` · `long` | maple, walnut, ivory, (brass), (steel), (glass), (rubber), red | `count`, `spacing`, `height`, `width`, `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 16 |
| `lever` | `lever` · `short` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `pivot`, `angle`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `lever` | `lever` · **`balanced`** | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `pivot`, `angle`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `lever` | `lever` · `long` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `pivot`, `angle`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `weight` | `weight` · `light` | (maple), walnut, (ivory), brass, steel, (glass), (rubber), (red) | `length`, `height`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `weight` | `weight` · **`standard`** | (maple), walnut, (ivory), brass, steel, (glass), (rubber), (red) | `length`, `height`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `weight` | `weight` · `heavy` | (maple), walnut, (ivory), brass, steel, (glass), (rubber), (red) | `length`, `height`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `pendulum` | `pendulum` · **`standard`** | maple, walnut, (ivory), brass, steel, (glass), (rubber), (red) | `length`, `angle`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `pendulum` | `pendulum` · `striker` | maple, walnut, (ivory), brass, steel, (glass), (rubber), (red) | `length`, `angle`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `pendulum` | `pendulum` · `swing` | maple, walnut, (ivory), brass, steel, (glass), (rubber), (red) | `length`, `angle`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `bell` | `bell` · `small` | (maple), (walnut), (ivory), brass, steel, (glass), (rubber), (red) | `length`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `bell` | `bell` · **`desk`** | (maple), (walnut), (ivory), brass, steel, (glass), (rubber), (red) | `length`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `bell` | `bell` · `large` | (maple), (walnut), (ivory), brass, steel, (glass), (rubber), (red) | `length`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `support` | `support` · `pad` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `support` | `support` · **`block`** | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `support` | `support` · `shelf` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `roller` | `roller` · `mini` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `roller` | `roller` · **`classic`** | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `roller` | `roller` · `wide` | maple, walnut, (ivory), (brass), (steel), (glass), (rubber), red | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `chime` | `chime` · `d5` | brass, steel | `width`, `height`, `length`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `chime` | `chime` · **`a5`** | brass, steel | `width`, `height`, `length`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `chime` | `chime` · `d6` | brass, steel | `width`, `height`, `length`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `candle` | `candle` · **`birthday`** | ivory, red | `height`, `length`, `friction`, `bounce` | `wind` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `candle` | `candle` · `tall` | ivory, red | `height`, `length`, `friction`, `bounce` | `wind` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `band` | `band` · **`short`** | red, rubber | `length`, `width`, `friction`, `bounce` | `stiffness`, `damping` | — | fixed · endpoints | `A`, `B` | 0 |
| `band` | `band` · `long` | red, rubber | `length`, `width`, `friction`, `bounce` | `stiffness`, `damping` | — | fixed · endpoints | `A`, `B` | 0 |
| `bellows` | `bellows` · **`standard`** | walnut, maple | `height`, `length`, `width`, `mass`, `friction`, `bounce` | `spring` | — | slide · fixed base (check for unsupported gaps) | — | 15 |
| `cup` | `cup` · **`standard`** | red, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `pinwheel` | `pinwheel` · **`standard`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `bolt` | `bolt` · **`standard`** | brass, steel | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `drag` | — | slide · fixed base (check for unsupported gaps) | — | 15 |
| `spool` | `spool` · **`sewing`** | red, ivory | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `spool` | `spool` · `reel` | red, ivory | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `blower` | `blower` · **`standard`** | red, ivory | `length`, `height`, `friction`, `bounce` | `wind` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `flag` | `flag` · **`standard`** | red, ivory | `height`, `length`, `mass`, `friction`, `bounce` | `spring`, `threshold` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `confetti` | `confetti` · **`standard`** | red, brass | `height`, `length`, `friction`, `bounce` | `threshold` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `coin` | `coin` · **`token`** | brass, steel | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `coin` | `coin` · `penny` | brass, steel | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `pencil` | `pencil` · **`standard`** | red, maple | `width`, `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `eraser` | `eraser` · **`standard`** | ivory, rubber | `length`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `ruler` | `ruler` · **`standard`** | maple, ivory | `length`, `angle`, `width`, `mass`, `friction`, `bounce` | `drag` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `clothespin` | `clothespin` · **`standard`** | maple, walnut | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `stapler` | `stapler` · **`standard`** | steel, red | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `book` | `book` · **`open`** | red, walnut | `length`, `angle`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `book` | `book` · `level` | red, walnut | `length`, `angle`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `book` | `book` · `steep` | red, walnut | `length`, `angle`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `tape` | `tape` · **`standard`** | ivory, red | `length`, `width`, `mass`, `friction`, `bounce` | `bore` | — | dynamic · free body | — | 7 |
| `pen` | `pen` · **`standard`** | brass, steel | `height`, `length`, `mass`, `friction`, `bounce` | `spring` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `pencilcase` | `pencilcase` · **`standard`** | red, walnut | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `spring`, `threshold` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `funnel` | `funnel` · **`standard`** | brass, steel | `length`, `width`, `height`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `spiral` | `spiral` · **`standard`** | maple, red | `length`, `height`, `width`, `friction`, `bounce` | `turns` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `bank` | `bank` · **`standard`** | maple, red | `length`, `height`, `width`, `angle`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `loop` | `loop` · **`desktop`** | maple, red | `length`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `loop` | `loop` · `floor` | maple, red | `length`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `halfpipe` | `halfpipe` · **`standard`** | maple, red | `length`, `height`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `tube` | `tube` · **`standard`** | glass, steel | `length`, `height`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `switchtrack` | `switchtrack` · **`standard`** | walnut, red | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `flap` | `flap` · **`standard`** | brass, red | `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `pegboard` | `pegboard` · **`standard`** | walnut, maple | `length`, `height`, `width`, `friction`, `bounce` | `rows` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `stairs` | `stairs` · **`standard`** | maple, red | `length`, `height`, `width`, `friction`, `bounce` | `steps` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `cord` | `cord` · **`twine`** | ivory, red | `length`, `width`, `friction`, `bounce` | — | — | fixed · endpoints | `A`, `B` | 0 |
| `cord` | `cord` · `rope` | ivory, red | `length`, `width`, `friction`, `bounce` | — | — | fixed · endpoints | `A`, `B` | 0 |
| `pulley` | `pulley` · **`standard`** | brass, red | `height`, `length`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | `A`, `B` | 0 |
| `drum` | `drum` · **`standard`** | walnut, brass | `height`, `length`, `width`, `mass`, `friction`, `bounce` | `wind`, `spring` | — | hinge · fixed base (check for unsupported gaps) | `A` | 0 |
| `tackle` | `tackle` · **`standard`** | brass, red | `height`, `length`, `width`, `friction`, `bounce` | — | — | fixed · fixed base (check for unsupported gaps) | `A`, `B` | 0 |
| `basket` | `basket` · **`standard`** | maple, walnut | `length`, `width`, `height`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 8 |
| `spring` | `spring` · **`standard`** | steel, red | `height`, `length`, `mass`, `friction`, `bounce` | `rate`, `preload` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `measure` | `measure` · **`standard`** | red, brass | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `pull` | — | slide · fixed base (check for unsupported gaps) | — | 15 |
| `trampoline` | `trampoline` · **`standard`** | red, maple | `length`, `height`, `mass`, `friction`, `bounce` | `rate` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `springscale` | `springscale` · **`standard`** | brass, red | `height`, `length`, `mass`, `friction`, `bounce` | `rate` | — | slide · fixed base (check for unsupported gaps) | — | 15 |
| `doorstop` | `doorstop` · **`standard`** | steel, brass | `height`, `length`, `mass`, `friction`, `bounce` | `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `egg` | `egg` · **`hen`** | ivory, maple | `length`, `height`, `mass`, `friction`, `bounce` | `taper` | — | dynamic · free body | — | 7 |
| `egg` | `egg` · `quail` | ivory, maple | `length`, `height`, `mass`, `friction`, `bounce` | `taper` | — | dynamic · free body | — | 7 |
| `rollingpin` | `rollingpin` · **`standard`** | maple, walnut | `length`, `width`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `ladle` | `ladle` · **`standard`** | steel, brass | `length`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `lid` | `lid` · **`standard`** | steel, brass | `length`, `angle`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `toaster` | `toaster` · **`standard`** | red, ivory | `height`, `length`, `width`, `mass`, `friction`, `bounce` | `preload`, `rate` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `toast` | `toast` · **`sandwich`** | maple, walnut | `height`, `width`, `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `toast` | `toast` · `thick` | maple, walnut | `height`, `width`, `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `whisk` | `whisk` · **`standard`** | steel, brass | `length`, `width`, `height`, `mass`, `friction`, `bounce` | `power` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `spinner` | `spinner` · **`standard`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `turns` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `ice` | `ice` · **`standard`** | glass, ivory | `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `mug` | `mug` · **`coffee`** | ivory, red | `length`, `height`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 8 |
| `mug` | `mug` · `soup` | ivory, red | `length`, `height`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 8 |
| `spur` | `spur` · **`standard`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `input`, `output`, `engaged` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `bevel` | `bevel` · **`standard`** | steel, brass | `length`, `height`, `mass`, `friction`, `bounce` | `input`, `output`, `engaged` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `rack` | `rack` · **`standard`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `run` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 22 |
| `cam` | `cam` · **`standard`** | red, brass | `length`, `height`, `mass`, `friction`, `bounce` | `lift` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `ratchet` | `ratchet` · **`standard`** | steel, brass | `length`, `height`, `mass`, `friction`, `bounce` | `teeth`, `engaged` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `geneva` | `geneva` · **`standard`** | red, steel | `length`, `height`, `mass`, `friction`, `bounce` | `slots`, `engaged` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `flywheel` | `flywheel` · **`bench`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `spin` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 14 |
| `flywheel` | `flywheel` · `mini` | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `spin` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 14 |
| `crank` | `crank` · **`standard`** | steel, brass | `length`, `height`, `mass`, `friction`, `bounce` | `rod` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `escapement` | `escapement` · **`standard`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `teeth`, `swing` | — | hinge · fixed base (check for unsupported gaps) | `drive` | 21 |
| `clockmotor` | `clockmotor` · **`standard`** | red, brass | `length`, `height`, `mass`, `friction`, `bounce` | `wind`, `stiffness`, `brake` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `fan` | `fan` · **`desktop`** | red, steel | `length`, `height`, `mass`, `friction`, `bounce` | `speed`, `energy` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `fan` | `fan` · `floor` | red, steel | `length`, `height`, `mass`, `friction`, `bounce` | `speed`, `energy` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `sailcart` | `sailcart` · **`standard`** | red, ivory | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `area` | — | dynamic · free body | — | 23 |
| `windsock` | `windsock` · **`standard`** | red, ivory | `length`, `height`, `width`, `mass`, `friction`, `bounce` | — | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `whistle` | `whistle` · **`alto`** | brass, steel | `length`, `height`, `friction`, `bounce` | `threshold` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `whistle` | `whistle` · `soprano` | brass, steel | `length`, `height`, `friction`, `bounce` | `threshold` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `balloon` | `balloon` · **`standard`** | red, ivory | `length`, `mass`, `friction`, `bounce` | `density` | — | dynamic · free body | — | 8 |
| `pingpong` | `pingpong` · **`standard`** | ivory, red | `length`, `mass`, `friction`, `bounce` | — | — | dynamic · free body | — | 7 |
| `parachute` | `parachute` · **`standard`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `vent` | — | dynamic · free body | — | 8 |
| `shutter` | `shutter` · **`standard`** | maple, red | `length`, `height`, `mass`, `friction`, `bounce` | `opening`, `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 35 |
| `vane` | `vane` · **`standard`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `bearing` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `glider` | `glider` · **`standard`** | ivory, red | `length`, `width`, `mass`, `friction`, `bounce` | `start`, `trim` | — | dynamic · free body | — | 7 |
| `gong` | `gong` · **`chamber`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `pitch` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `gong` | `gong` · `concert` | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `pitch` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `snare` | `snare` · **`marching`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `rate` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `snare` | `snare` · `piccolo` | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `rate` | — | slide · fixed base (check for unsupported gaps) | — | 14 |
| `triangle` | `triangle` · **`standard`** | steel, brass | `length`, `height`, `mass`, `friction`, `bounce` | `pitch` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `castanets` | `castanets` · **`standard`** | walnut, maple | `length`, `width`, `mass`, `friction`, `bounce` | `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `tambourine` | `tambourine` · **`standard`** | red, maple | `length`, `height`, `mass`, `friction`, `bounce` | `gap` | — | dynamic · free body | — | 7 |
| `cymbal` | `cymbal` · **`standard`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `pitch`, `tilt` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `kalimba` | `kalimba` · **`thumb`** | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `pitch` | — | hinge · fixed base (check for unsupported gaps) | — | 42 |
| `kalimba` | `kalimba` · `keys` | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `pitch` | — | hinge · fixed base (check for unsupported gaps) | — | 42 |
| `musicbox` | `musicbox` · **`standard`** | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `pitch`, `turns`, `speed`, `latch` | — | hinge · fixed base (check for unsupported gaps) | — | 21 |
| `maraca` | `maraca` · **`standard`** | red, maple | `length`, `mass`, `friction`, `bounce` | `grain` | — | dynamic · free body | — | 7 |
| `singingbowl` | `singingbowl` · **`standard`** | brass, steel | `length`, `height`, `friction`, `bounce` | `pitch` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `tank` | `tank` · **`header`** | brass, steel | `length`, `height`, `width`, `friction`, `bounce` | `fill`, `rate` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `tank` | `tank` · `cistern` | brass, steel | `length`, `height`, `width`, `friction`, `bounce` | `fill`, `rate` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `stopcock` | `stopcock` · **`standard`** | brass, steel | `length`, `height`, `friction`, `bounce` | `open`, `rate` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `gutter` | `gutter` · **`eaves`** | red, ivory | `length`, `height`, `width`, `friction`, `bounce` | `loss` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `gutter` | `gutter` · `flume` | red, ivory | `length`, `height`, `width`, `friction`, `bounce` | `loss` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `waterwheel` | `waterwheel` · **`standard`** | maple, walnut | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `drag` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `cork` | `cork` · **`float`** | maple, red | `length`, `height`, `mass`, `friction`, `bounce` | `drag` | — | dynamic · free body | — | 8 |
| `cork` | `cork` · `column` | maple, red | `length`, `height`, `mass`, `friction`, `bounce` | `drag` | — | dynamic · free body | — | 8 |
| `siphon` | `siphon` · **`standard`** | brass, steel | `length`, `height`, `friction`, `bounce` | `prime`, `bore`, `depth` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `sponge` | `sponge` · **`standard`** | ivory, red | `length`, `height`, `width`, `friction`, `bounce` | `porosity`, `fill` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `wateringcan` | `wateringcan` · **`standard`** | red, ivory | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `fill`, `lean`, `rate` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `drain` | `drain` · **`standard`** | brass, steel | `length`, `height`, `width`, `friction`, `bounce` | `rate` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `screw` | `screw` · **`standard`** | brass, steel | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `turns`, `speed` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `locomotive` | `locomotive` · **`local`** | red, ivory | `mass`, `friction`, `bounce` | `wind`, `speed`, `drive` | — | dynamic · free body | — | 22 |
| `locomotive` | `locomotive` · `express` | red, ivory | `mass`, `friction`, `bounce` | `wind`, `speed`, `drive` | — | dynamic · free body | — | 22 |
| `railway` | `railway` · **`level`** | maple, walnut | `length`, `friction`, `bounce` | `curve` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `railway` | `railway` · `left` | maple, walnut | `length`, `friction`, `bounce` | `curve` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `railway` | `railway` · `right` | maple, walnut | `length`, `friction`, `bounce` | `curve` | — | fixed · fixed base (check for unsupported gaps) | — | 7 |
| `top` | `top` · **`circus`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `speed`, `lean` | — | dynamic · free body | — | 7 |
| `top` | `top` · `button` | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `speed`, `lean` | — | dynamic · free body | — | 7 |
| `horse` | `horse` · **`standard`** | maple, walnut | `length`, `mass`, `friction`, `bounce` | `lean` | — | dynamic · free body | — | 8 |
| `yoyo` | `yoyo` · **`short`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `drop`, `axle`, `loss` | — | dynamic · free body | — | 14 |
| `yoyo` | `yoyo` · `long` | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `drop`, `axle`, `loss` | — | dynamic · free body | — | 14 |
| `penguin` | `penguin` · **`standard`** | ivory, red | `length`, `mass`, `friction`, `bounce` | `lean`, `ballast` | — | dynamic · free body | — | 7 |
| `jackbox` | `jackbox` · **`standard`** | red, ivory | `length`, `mass`, `friction`, `bounce` | `travel`, `spring`, `bow` | — | hinge · fixed base (check for unsupported gaps) | — | 36 |
| `cradle` | `cradle` · **`standard`** | steel, brass | `length`, `height`, `mass`, `friction`, `bounce` | `draw` | — | hinge · fixed base (check for unsupported gaps) | — | 42 |
| `duck` | `duck` · **`standard`** | ivory, red | `mass`, `friction`, `bounce` | `offset` | — | dynamic · free body | — | 22 |
| `ladder` | `ladder` · **`standard`** | maple, walnut | `height`, `mass`, `friction`, `bounce` | `lean`, `slack` | — | hinge · fixed base (check for unsupported gaps) | — | 50 |
| `magnet` | `magnet` · **`bar`** | red, steel | `length`, `mass`, `friction`, `bounce` | `field` | — | dynamic · free body | — | 8 |
| `magnet` | `magnet` · `strong` | red, steel | `length`, `mass`, `friction`, `bounce` | `field` | — | dynamic · free body | — | 8 |
| `reed` | `reed` · **`standard`** | maple, walnut | `length`, `friction`, `bounce` | `threshold` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `battery` | `battery` · **`six`** | maple, walnut | `length`, `friction`, `bounce` | `volts`, `energy`, `enabled` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `battery` | `battery` · `three` | maple, walnut | `length`, `friction`, `bounce` | `volts`, `energy`, `enabled` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `lead` | `lead` · **`jumper`** | red, rubber | `length`, `width`, `friction`, `bounce` | — | — | fixed · endpoints | `A`, `B` | 0 |
| `lead` | `lead` · `long` | red, rubber | `length`, `width`, `friction`, `bounce` | — | — | fixed · endpoints | `A`, `B` | 0 |
| `pad` | `pad` · **`standard`** | red, ivory | `length`, `mass`, `friction`, `bounce` | `press` | — | slide · fixed base (check for unsupported gaps) | `terminals` | 16 |
| `lamp` | `lamp` · **`pearl`** | maple, walnut | `length`, `height`, `friction`, `bounce` | `ohms` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `lamp` | `lamp` · `tall` | maple, walnut | `length`, `height`, `friction`, `bounce` | `ohms` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `coil` | `coil` · **`standard`** | brass, steel | `length`, `friction`, `bounce` | `ohms`, `strength` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `motor` | `motor` · **`brisk`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `ohms`, `ratio`, `brake` | — | hinge · fixed base (check for unsupported gaps) | `terminals` | 17 |
| `motor` | `motor` · `lift` | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `ohms`, `ratio`, `brake` | — | hinge · fixed base (check for unsupported gaps) | `terminals` | 17 |
| `solenoid` | `solenoid` · **`standard`** | brass, steel | `length`, `mass`, `friction`, `bounce` | `ohms`, `force`, `spring` | — | slide · fixed base (check for unsupported gaps) | `terminals` | 17 |
| `buzzer` | `buzzer` · **`alto`** | red, ivory | `length`, `friction`, `bounce` | `ohms`, `pitch` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `buzzer` | `buzzer` · `tenor` | red, ivory | `length`, `friction`, `bounce` | `ohms`, `pitch` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `lift` | `lift` · **`hoist`** | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `weight`, `brake`, `start` | — | slide · fixed base (check for unsupported gaps) | — | 22 |
| `lift` | `lift` · `freight` | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `weight`, `brake`, `start` | — | slide · fixed base (check for unsupported gaps) | — | 22 |
| `drawbridge` | `drawbridge` · **`span`** | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `raise`, `spring`, `drag` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `drawbridge` | `drawbridge` · `crossing` | walnut, maple | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `raise`, `spring`, `drag` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `trapdoor` | `trapdoor` · **`standard`** | red, ivory | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `trip`, `brake` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `trolley` | `trolley` · **`express`** | red, ivory | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `fall`, `brake`, `load` | — | slide · fixed base (check for unsupported gaps) | — | 15 |
| `trolley` | `trolley` · `delivery` | red, ivory | `length`, `height`, `width`, `mass`, `friction`, `bounce` | `fall`, `brake`, `load` | — | slide · fixed base (check for unsupported gaps) | — | 15 |
| `stage` | `stage` · **`turn`** | walnut, maple | `length`, `height`, `mass`, `friction`, `bounce` | `turns`, `speed` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `stage` | `stage` · `waltz` | walnut, maple | `length`, `height`, `mass`, `friction`, `bounce` | `turns`, `speed` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `curtains` | `curtains` · **`puppet`** | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `ohms`, `pull`, `brake` | — | slide · fixed base (check for unsupported gaps) | `terminals` | 25 |
| `curtains` | `curtains` · `theatre` | red, ivory | `length`, `height`, `mass`, `friction`, `bounce` | `ohms`, `pull`, `brake` | — | slide · fixed base (check for unsupported gaps) | `terminals` | 25 |
| `clapper` | `clapper` · **`standard`** | walnut, maple | `length`, `height`, `mass`, `friction`, `bounce` | `raise`, `spring` | — | hinge · fixed base (check for unsupported gaps) | — | 15 |
| `sign` | `sign` · **`desk`** | walnut, maple | `length`, `height`, `mass`, `friction`, `bounce` | `ohms`, `speed` | `message` | hinge · fixed base (check for unsupported gaps) | `terminals` | 58 |
| `sign` | `sign` · `marquee` | walnut, maple | `length`, `height`, `mass`, `friction`, `bounce` | `ohms`, `speed` | `message` | hinge · fixed base (check for unsupported gaps) | `terminals` | 58 |
| `spotlight` | `spotlight` · **`pin`** | brass, steel | `length`, `height`, `friction`, `bounce` | `ohms`, `tilt`, `focus`, `output` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `spotlight` | `spotlight` · `flood` | brass, steel | `length`, `height`, `friction`, `bounce` | `ohms`, `tilt`, `focus`, `output` | — | fixed · fixed base (check for unsupported gaps) | `terminals` | 9 |
| `disco` | `disco` · **`club`** | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `speed`, `drag` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
| `disco` | `disco` · `ballroom` | brass, steel | `length`, `height`, `mass`, `friction`, `bounce` | `speed`, `drag` | — | hinge · fixed base (check for unsupported gaps) | — | 14 |
