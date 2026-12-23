# 睿睿的成年猫模型

主角 ID 是 `ruirui`，保留原有模型资源名和中间文件名以兼容既有加载器。网页直接加载 `public/models/dango.glb`。这个文件以米为单位，鼻尖沿 +X，Y 轴朝上，Z 轴指向猫的左侧。网页使用原始顶点、面、法线、毛向、毛长和骨骼权重，毛色与眼睛由 `src/pet/pigment.ts` 和 `src/pet/furSystem.ts` 渲染。编辑材质、骨架和曲线毛可使用单独输出的 Ruirui.blend。两套渲染器的光线、毛发和眼部材质会有差异。

## 重新生成

从项目根目录运行。建模脚本在 Python 3.12、NumPy 1.26.4、SciPy 1.14.1、scikit-image 0.25.2、trimesh 4.7.4、fast-simplification 0.1.12 和 Pillow 13 下验证。Blender 导出脚本在单独的 Python 3.11 环境中使用 bpy 4.3 和 NumPy 1.26。

```powershell
python -B modeling/fit.py ../output/pet-3d-studio/Mochi/fit
python -B modeling/bind.py
python -B modeling/measure.py
python -B modeling/report.py ../output/pet-3d-studio/Mochi/fit
```

第一条命令对头部、耳廓、躯干与四肢计算 100 轮改动并写入 `modeling/shape.json`。只需按已保存参数重建时，直接运行第二条。它会写入网页模型和归档目录下的 `Mochi/Dango.npz`。在带 bpy 的 Python 环境运行 `python -B modeling/export_blender.py --render` 即可将该中间文件转换为可编辑的 Blender 场景。网页动画由 TypeScript 实时驱动。

## 检查范围

目标函数同时约束形体参数与表面采样点。初始值和目标值采用毫米，根据成年猫的目标比例和造型取舍设定。拟合分数仅用来比较形体差异。每轮保存几何检查、正面和侧面投影、参数与网格摘要。`measure.py` 按成品三角面复核接地、对称与闭合性，按 15 个截面测量眉弓与上睑相对角膜中线的前伸量，另沿局部法线测量上睑折边本身的隆起。网页测试可用 `npm test` 运行。网页和 Blender 共用面部定位与切向毛流。`face.follicles` 储存单侧三排共 12 个须囊的三维坐标。另一侧沿 Z 轴镜像。暗点和曲线胡须共用这些根点，建模与构建均无需参考照片。眨眼时，网页的毛发和皮肤着色器按同一条眼睑曲线更新。网页将视线折射到角膜后方 3.2 毫米处的虹膜平面。Blender 的虹膜为静态贴图。GLB 的 `_MASKS.w` 在足底 9 毫米内记录掌趾垫皮革遮罩，在头部正值表示眼睑，负值标识内耳绒毛。主掌垫和四颗趾垫的起伏位于闭合网格本身。Blender 导出时加上 `--render` 可同时检查棚拍、脚底和无材质白模。`coat.py` 以绑定空间坐标生成牛眼纹、项链纹和粗尾环。`_TABBY` 是网页和 Blender 共用的线性 RGB 颜色层。照片不参与数据打包。运行 `node modeling/offline.mjs` 可生成包含全部预设模型的离线版 `Dango.html`。

## 睿睿的局部检查

- 保留现有身体只拟合面颊时，可执行 `python -B modeling/fit.py ../output/pet-3d-studio/Mochi/fit --cheeks-only`，随后按上方顺序重新绑定并测量。`shape.json` 中的 `cheekInset` 为各高度的外颊内收量，单位为毫米。`bind.py` 在确定简化后的拓扑和骨骼权重后应用曲线，仅修改外颊横向位置，然后更新表面法线和毛流。完整拟合也包含该步骤。

- 站姿以圆拱胸腰、后腹下垂和厚颈为基础。`BODY_DROP` 记载躯干降低 12 毫米，`HEAD_DROP` 将颅骨、耳朵及面部标记整体降低 22 毫米。头部雕塑函数在局部坐标中求值，绑定后眼、鼻和须囊使用模型坐标。调整颈部时请同时检查低头后的皮肤朝向。
- `measure.py` 在 X 为 −90 至 60 毫米处每隔 15 毫米测量一次背线与腹线。测点取自中缝三角边的交点。躯干较平缓的区域可能跨越整条取样带，不能单靠带内顶点估计厚度。模型体积仅代表闭合曲面包围的空间，不用于估算体重。

- 头部拟合以眼裂半径 11.16 与 9.29 毫米、6.3° 上扬角为目标。眼眶连同上睑向后收，眉弓覆盖量取成品表面在眼心左右 7 毫米范围的截面。眼睛静息时的上睑高度系数 `LID_CREST` 与网页、Blender 的眼缘公式须一同调整。
- 额纹、耳皮、牛眼纹及背部银底在 `coat.py` 生成。网页 `agouti` 与 Blender 毛发材质对银灰毛丝的末段着深色，使用各自的随机种子。网页光照测试按正交镜头下瞳孔中央暗带的连续像素宽度检查静息瞳孔。
- 睡姿检查覆盖两侧颈肩面片的侧向投影、胸肋支撑、鼻尖净空与四爪弯曲。侧面投影用于追踪原先折叠的部位，不能判定全部姿势下的网格自交。
