# Ruirui · V9b

## Stage C material checks

The web skin, UV corners, bones, weights, eyelid controls and eye triangles stay registered to V9a. The new `polish.py` functions use the UV observations in three-dimensional rest coordinates. Nasal normals are blended before tangent projection. The web substrate derives the sole colour weight separately from the anatomical root exclusion mask, leaving the interactive strand solver unchanged.

Before rebuilding, keep the previous GLB and rig arrays in `work/stageC/v9a/` and its same-camera images in `work/stageC/v9a/views/` under the private output directory. The original V9a boards are backed up separately. After all runtime captures, run `python "$p\verify_polish.py" "$out"` for the paired mesh and colour checks. The board command below also writes the ten-pair comparison.

## Stage B web and studio assets

The entry point is the approved A2 file. The B exporter reads that file, triangulates its evaluated quads and keeps each optical layer. The only legacy GLB input is the frozen rest-rig metadata in the private snapshot. The earlier geometry builder is not imported.

Use Blender 5.3.0 and Python 3.12 with NumPy, SciPy, Pillow and xatlas. Set the private project folder in `$out`, the Blender executable in `$blender`, the private view manifest in `$manifest` and the approved rig snapshot in `$rest`. Supply the local HD photo folder, survey keyframes and close-ups via `RUIRUI_HD`, `RUIRUI_SURVEY` and `RUIRUI_CLOSEUPS`. Keep the manifest, samples, snapshots and presentation sheets outside the repository.

```powershell
$p = Join-Path (Get-Location) 'modeling\blender_anatomy'
$w = Join-Path $out 'work\stageB'
$source = Join-Path $out 'Ruirui_Anatomy.blend'
$media = Join-Path (Split-Path $out -Parent) 'Mochi'
New-Item -ItemType Directory -Force -Path "$w\_before" | Out-Null
if (!(Test-Path "$w\_before\dango.glb")) { Copy-Item -LiteralPath $rest -Destination "$w\_before\dango.glb" }
& $blender -b $source --python-exit-code 1 -P "$p\extract.py"
python "$p\charts.py" "$w"
python "$p\rig_export.py" "$w"
python "$p\calibrate.py" "$w" "$manifest"
& $blender -b $source --python-exit-code 1 -P "$p\bake_pbr.py" --
python "$p\compress.py" "$w"
python "$p\web_asset.py" "$w" public/models/dango.glb
& $blender -b --factory-startup --python-exit-code 1 -P "$p\verify_web.py" -- "$w" public/models/dango.glb
& $blender -b $source --python-exit-code 1 -P "$p\bake_pbr.py" -- --finish
& $blender -b "$media\Ruirui.blend" --python-exit-code 1 -P "$p\render_pbr.py"
npm test
npm run build
node tests/performance.mjs
node modeling/offline.mjs
Copy-Item -LiteralPath "$media\Dango.html" -Destination "$media\Ruirui.html"
```

The private browser harness loads the self-contained application, runs `review.js` for bone-relative views and records the normal pointer handler at 108,000 strands. After capturing the standard views, the four plantar views and the pointer passes, use `python "$p\boards_b.py" "$out"` to assemble the private boards.

### Representation and validation

- The source has 54,918 welded positions. The triangulated runtime adds 742 linear edge samples at the eyes. The only rest-coordinate adjustment is a plantar crown of at most 0.008 mm on flat sole vertices, leaving one load point at ground level on each pad. This limits duplicate floor seeds while keeping all 20 contacts. The original A2 file stays unchanged.
- The compact GLB stores welded indices for support, UV splits for rendering, four sorted influences per vertex, octahedral flow, tissue masks and sparse spherical eyelid displacement. The two eye passes per side preserve all six component meshes, with separate treatment of the lacrimal tissues. Runtime eye shaders provide the optical effects. The artist file includes the registered eye layers, rest curves and two corrective endpoints. The WebGL groom uses the frozen interactive solver.
- Geometric measurements in the motion tests follow the A2 rest-pose proportions and its asymmetric eyelids, ears and muzzle. The mirrored-vertex fraction is an exact regression fingerprint at the existing micrometre precision. The digit sections measure the new V grooves and the ventral section follows the hind-leg axis. Motion, floor contact, neck orientation, clearance, brush, and rendered blink/joy leakage checks stay in place.

## Stage A2 clay study

This package builds a rest-pose Blender scene. All coordinates are authored in millimetres and stored in metres, with X pointing toward the nose, Y pointing up and Z positive on the left. The clay entry point writes no viewer assets.

## Rebuild in PowerShell

Run from the pet studio repository. Supply the private output folder in `$out` and the Blender 5.3.0 executable in `$blender`. Building replaces the named study in that folder. The source images required by the comparison board stay outside the repository.

```powershell
$p = Join-Path (Get-Location) 'modeling\blender_anatomy'
& $blender -b --factory-startup --python-exit-code 1 -P "$p\build.py" -- "$out"
& $blender -b "$out\Ruirui_Anatomy.blend" --python-exit-code 1 -P "$p\verify.py"
& $blender -b "$out\Ruirui_Anatomy.blend" --python-exit-code 1 -P "$p\render.py" --
python "$p\boards.py" "$out"
```

The first three commands use Blender's Python. The last uses Pillow and the Windows fonts listed in `boards.py`. The studio used Cycles with an OptiX device. The face board uses the same three local environment variables as Stage B. Keep all frames, renders, generated meshes and reports in the private output area.

## A1 and A2 comparison

The private snapshot in `work/stageA1/` contains the original blend, measurements and Cycles tiles. With that snapshot in place, compare the saved surfaces and build the paired-view sheet using these additional commands.

```powershell
& $blender -b "$out\Ruirui_Anatomy.blend" --python-exit-code 1 -P "$p\compare.py"
python "$p\boards.py" "$out" revisions
```

The audit samples all twelve seams at the same paw coordinates in both versions. Its downward rays test the web for open slits. The two separate cleft measurements use axial tip setback and vertical relief between adjacent knuckle crests. The A2 digits share the web along the full arc. Each digit still owns its knuckle, claw hood and pad. No pose-dependent separation has been tested.

## Working on the geometry

- `portrait.py`, `auricle.py`, `eyes.py`, `axial.py` and `limbs.py` author control loops with shared vertices. Each opening is replaced by a connected sequence of loops. The cornea, iris, sclera, pupillary insert, tear film and medial corner remain separate for each eye.
- `patches.py` creates mesh data and modifiers. `detail.py` refines the nasal plate and measures the original landmark vertices after subdivision. `inspect_skin.py` checks the closed surface, and `verify.py` checks the reopened file and the registration of the cutaway layers.
- `skeleton.py` builds the guide meshes. `layers.py` produces separate tissue meshes from the same face partitions that form the continuous skin. Their perimeters are open by design. Source parameters drive both representations on a rebuild. Editing one representation in Blender does not update the other.
- Collections 01 and 02 are disabled initially. Toggle their viewport monitor icons in the Outliner. Hide 03 while inspecting 02 to avoid coincident surfaces. Collection 04 contains the registered eye inserts. Use the skin's named vertex groups to isolate a patch in Edit Mode.
- `render.py` applies disassembly offsets in memory only. Pass `preview` after `--` to render smaller tiles or select `face`, `macro`, `foot`, `body`, `layers` or individual shot names. The macro board requires both macro and foot shots. The final four plates are assembled from 36 Cycles views.
