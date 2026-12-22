# 团子的成年猫模型

网页直接加载 `public/models/dango.glb`。这个文件以米为单位，鼻尖沿 +X，Y 轴朝上，Z 轴指向猫的左侧。网页使用原始顶点、面、法线、毛向、毛长和骨骼权重，毛色与眼睛由 `src/pet/pigment.ts` 和 `src/pet/furSystem.ts` 渲染。编辑材质、骨架和曲线毛可使用单独输出的 Dango.blend。两套渲染器的光线、毛发和眼部材质会有差异。

## 重新生成

从项目根目录运行。建模脚本在 Python 3.12、NumPy 1.26.4、SciPy 1.14.1、scikit-image 0.25.2、trimesh 4.7.4、fast-simplification 0.1.12 和 Pillow 13 下验证。Blender 导出脚本在单独的 Python 3.11 环境中使用 bpy 4.3 和 NumPy 1.26。

```powershell
python -B modeling/fit.py ../output/pet-3d-studio/Mochi/fit
python -B modeling/bind.py
python -B modeling/measure.py
python -B modeling/report.py ../output/pet-3d-studio/Mochi/fit
```

第一条命令保留已拟合的躯干与四肢参数，对头部与耳廓计算 100 轮改动并写入 `modeling/shape.json`。只需按已保存参数重建时，直接运行第二条。它会写入网页模型和归档目录下的 `Mochi/Dango.npz`。在带 bpy 的 Python 环境运行 `python -B modeling/export_blender.py --render` 即可将该中间文件转换为可编辑的 Blender 场景。网页动画由 TypeScript 实时驱动。

## 检查范围

目标函数同时约束形体参数与表面采样点。初始值和目标值采用毫米，根据成年猫的目标比例和造型取舍设定。拟合分数仅用来比较形体差异。每轮保存几何检查、正面和侧面投影、参数与网格摘要。`measure.py` 按成品三角面复核接地、对称与闭合性，按 15 个截面测量眉弓与上睑相对角膜中线的前伸量，另沿局部法线测量上睑折边本身的隆起。网页测试可用 `npm test` 运行。网页和 Blender 共用面部定位与切向毛流。`face.follicles` 储存单侧三排共 12 个须囊的三维坐标。另一侧沿 Z 轴镜像。暗点和曲线胡须共用这些根点，建模与构建均无需参考照片。眨眼时，网页的毛发和皮肤着色器按同一条眼睑曲线更新。网页将视线折射到角膜后方 3.2 毫米处的虹膜平面。Blender 的虹膜为静态贴图。GLB 的 `_MASKS.w` 在足底 9 毫米内记录掌趾垫皮革遮罩，在头部正值表示眼睑，负值标识内耳绒毛。主掌垫和四颗趾垫的起伏位于闭合网格本身。Blender 导出时加上 `--render` 可同时检查棚拍、脚底和无材质白模。参考链接见导出的 review.html。运行 `node modeling/offline.mjs` 可生成包含全部预设模型的离线版 `Dango.html`。
