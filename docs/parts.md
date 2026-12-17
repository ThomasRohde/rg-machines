# Adding parts to RG Machines

Use the smallest change that describes the object. A different size or tuning is a **preset**. A new search result with its own defaults is a **family**. A new shape, joint or contact behavior needs a **mechanism**.

## A worked preset

Add this line to the marble family's `variants` array in [inventory.ts](../src/catalog/inventory.ts).

```ts
{id:'pearl', label:'Pearl 18 mm', values:{length:.018, mass:.0075}},
```

The standard 36 mm ball weighs 60 g. Halving its diameter at constant density reduces mass eightfold. Here `length` stores diameter in metres and `mass` stores kilograms. All four marble finishes and the existing sphere behavior apply. [The data-only preset test](../src/catalog/catalog.test.ts) exercises this exact addition without shipping it.

Open the development workshop and search for **pearl** or **18mm steel ball**. Select the finish, preview at full scale, place it on an empty surface and verify the inspector and exported design. The picker needs no edits. A preset can temporarily use the family's default image for the same finish. Capture its own images before shipping.

```powershell
# In one terminal
.\Start-Workshop.ps1 -Development -Port 5173

# From another terminal in this checkout, after adding the preset
$env:RG_PHOTO = 'marble/pearl'
.\Start-Workshop.ps1 -Task thumbnails
Remove-Item Env:RG_PHOTO
```

The [studio](../tests/studio.ts) renders the actual local meshes into transparent 432 × 240 WebP files in `src/photos`. The selector accepts `family`, `family/preset` or `family/preset/finish`. Omit it to regenerate everything. Set `RG_DEV` if the development preview uses another port. Confirm the new files, the thumbnail at shelf size and the true-scale preview. The studio fits the full choice to the picture, including every tile of a domino row. It checks the opaque pixel bounds after encoding to catch missing or clipped parts.

To refresh example cards, run `node scripts/catalog-covers.mjs NEW_DIRECTORY` from the checkout with headless Chrome available. Append one or more slugs to select examples. The [cover camera list](../tests/catalog-covers.ts) specifies the time, viewing direction and framing of each scene. Inspect the 864 × 432 images before copying them into `src/collection/previews`.

## Family, choice and instance

- Give the family a stable lowercase ID, a supported `kind`, a name, type, useful actions, synonyms, a short description, a list of finishes and a default preset. Add one [Family](../src/catalog/catalog.ts) in the inventory. Preset IDs are unique within each family. Use letters, digits and hyphens, beginning with a letter. Reserve retired IDs so old sets cannot silently change meaning.
- A saved [Choice](../src/catalog/catalog.ts) stores family ID, preset ID and finish. One favorite and the last used preset per family keep the shelf compact. A tray or [kit](../src/catalog/kits.ts) can combine several sizes and finishes of a family. A saved set snapshots those choices in order. Missing entries remain visible as unavailable.
- The [catalog](../src/catalog/catalog.ts) resolves a choice against the mechanism defaults and validates the recipe. A preview is an [Insertion](../src/documents/insert.ts) on a single editor revision. Confirming it inserts one [Part](../src/model.ts) with an instance ID, transform, dimensions and physical values. The saved design remains reproducible when a catalog default changes. Part names, favorite stars and kits never trigger simulation.
- Keep the eight `essentials` stable. They retain the original one-click suggestions, including a light maple striker after a lever. Explicit presets retain their dimensions when placed. Search, grid, Quick insert, trays and kits share the same catalog.

## A genuinely new mechanism

Follow [Roller and Chime bar](../src/physics/props.test.ts) end to end.

1. Add the kind and any physical data to [model.ts](../src/model.ts). Register SI defaults, motion, editable fields, labels, permitted finishes and relevant capabilities in [mechanisms.ts](../src/catalog/mechanisms.ts). Extend [validation](../src/documents/format.ts) for new values and events. Keep the existing size and simulation limits. Preserve the meaning of omitted legacy fields.
2. Define bodies, collider sizes, local orientations, anchors and stable moving keys in [layout.ts](../src/physics/layout.ts). [Rapier](../src/physics/simulate.ts) derives inertia from each collider and its mass. Split the total mass explicitly for compound bodies. Supply joints, limits, damping and continuous collision detection where appropriate. Keep the worker independent of the catalog UI, Three.js and browser storage.
3. Build the matching meshes in [parts.ts](../src/art/parts.ts). Check body-local transforms, disposal, picking and contact shadows. Define clearance and suggested connections with a reason in [placement.ts](../src/documents/placement.ts). Share those rules between click, drag and preview. Verify the starting geometry and actual energy transfer separately.
4. Add dimension text, any field units or ranges, a fallback [icon](../src/ui/common.tsx), the inventory entry and its studio photos. Optional kit membership only supplies a list of choices. For a sounding object, identify the resonating collider, measure an incoming strike, reject resting loads and validate recorded hits. Route [voices](../src/cinema/voices.ts) through audition, playback and export. Check the timeline, director and diagnostics.
5. Test free motion, rotated placement, invalid overlaps, a successful transfer and a negative control. A useful reference is [Rolling Chime](../examples/rolling-chime.rg.json). A straight ramp, roller, eight tiles and brass A5 should sound at 1.008 s. Remove the roller, run in silence and undo. Compare contacts and all recorded poses. Reopen the design, link and take, then verify the established machines against the independent files under `review/`.

## Adding a collection release

1. Give each family a stable ID in [model.ts](../src/model.ts). Put the dimensions, supported finishes and calibrated fields in a [specification](../src/props/spec.ts) and register the group with [registry.ts](../src/props/registry.ts). The default shelf stays separate. Fill in the searchable [stock descriptions](../src/catalog/stock.ts), icons and a curated kit.
2. Share a layout between placement, rendering, connections and the solver. Use the [rig helpers](../src/props/rig.ts) to describe bodies in their mount coordinates. Supply a test with a working transfer and a physically motivated failure. Keep the example's IDs and timing out of simulation and rendering code.
3. Build the actual object in the studio. Set `RG_PHOTO` to a comma-separated list of family IDs for a partial refresh. Inspect each image, including alternate finishes.
4. Register the scene, preview and explanatory text in [collection](../src/collection). Add an independent success condition and removable part to its [tests](../src/collection/collection.test.ts), then record the batch in the [inventory history](../tests/release-inventory.ts). Run `RG_TRIALS` with that scene's slug for ten fresh simulations. The [browser checks](../tests/releases.spec.ts) exercise the most recent ten by default. Set `RG_BATCH` to replay an earlier group.
5. For a drawer and dock refresh, `RG_PARTS_ONLY=1` limits the review capture to the two parts views and their gallery previews. Inspect those files before updating the tracked copies.

## Check the result

Run the [standard checks](../README.md#verify-the-build), including both builds. With a production preview on port 4173, `review:parts` captures the public workflow, example, film and control runs. `benchmark:parts` builds an isolated test page and adds 250, 1,000 and 5,000 synthetic families. Run measurements one at a time. Both scripts write to `output/prop-library/`. Their synthetic inventory and captures stay out of both distribution builds.
