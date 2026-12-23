# 睿睿 V3.1 模型

主角 ID 为 `ruirui`。为兼容宠物之家和自定义猫，资源仍使用 `public/models/dango.glb`。建模单位是毫米，导出单位是米。+X 指向鼻尖，+Y 朝上，+Z 指向猫左侧。

## 重建

从项目根目录运行。几何环境使用 Python 3.12、NumPy、SciPy、scikit-image、trimesh、fast-simplification、Pillow 和 xatlas 0.0.11。Blender 环境使用单独的 Python 3.11、bpy 4.3 与 NumPy。没有任何步骤读取私人素材。

```powershell
python -B modeling/fit.py
python -B modeling/bind.py
python -B modeling/measure.py
python -B modeling/report.py
# 切换到 bpy 环境
python -B modeling/export_blender.py --render
node modeling/offline.mjs
npm test
npm run build
```

- `fit.py` 根据手工确定的眼距、眼裂、耳根与鼻梁约束求解成对标记，保留 `shape.json` 中的躯干参数。实拍没有长度标尺，这些参数只描述模型。
- `kitten.py` 构造颅顶、颞部、额鼻骨、颧弓与吻垫。先提取半身等值面并镜像，再在面颊、耳、鼻和脚掌处局部细分。鼻孔和人中由隐式场控制，局部沿鼻尖方向重新投射。
- `kitten.py` 在头骨场内用五次插值衔接球面眼睑和颅面。`orbits.py` 在眼轴坐标下细分同一曲面，重投影边界和 22 圈活动眼睑，接入睑缘和眼窝。上睑用三次曲线下垂，中央下移 1.06 毫米，下睑不动。虹膜上方的遮覆率取上睑弧顶与虹膜顶部之差，除以虹膜直径。主体、两只独立眼球在 GLB 中分别命名为 Body、EyeL、EyeR。左右眼各有内层虹膜碗与外层角膜。主体携带 Blink、Smile 形态键。网页按球面距离修正每个过渡位置，Blender 用附加校正形态键补偿闭眼中点。
- `atlas.py` 展开单侧 UV 后映射对侧，单独为前脸安排连续区域，再沿梳毛向量采样三组独立的三维噪声，将微纤维叠在 `coat.py` 的连续三维毛色场上，烘焙 2048 × 2048 的底色、微法线和粗糙度图。三个文件内嵌在 GLB 和 Blender 中。UV 接缝处重复的渲染顶点通过 `_WELD` 还原为单一闭合体。照片自定义使用独立的投影坐标。
- 默认产物目录为 `../output/pet-3d-studio/Mochi`，包含中间数据 `Dango.npz`、`sculpt.npz` 和 `atlas.npz`。只改材质时可用 `bind.py --reuse-sculpt --reuse-uv`。几何或拓扑变化后执行完整重建。xatlas 也可以放在该目录的 `model-deps` 下。
- `measure.py` 对焊接后的身体检查拓扑、镜像、20 个掌趾垫、11 处背腹截面和双眼眉弓，并抽样对比眼周混合区的一阶、二阶导数，按三角面面积统计背侧深色覆盖率。浏览器测试用 Chromium 读取像素，确认眼球关灯无亮度，闭眼后眼球不漏出。若系统没有 Edge 或 Chrome，设置 `CHROME_BIN` 指向 Chromium。
- 网页运行时使用掌趾着地点和刚性两段逆运动学。后腿先解固定长度的跖骨，再求膝关节。蹬地时飞节展开，摆动时抬升屈曲。腰背跟随两次支撑载荷起伏，前腕摆动时向下弯曲，飞节先蹬伸再收折。行走尾姿向后上方延伸，尾巴按独立的低频时钟轻摆，尾根到尾端依次滞后。侧视取景随尾尖后伸量调节。步态从左后爪开始，步幅约 17.84 厘米，整掌支撑占 1.14 秒周期的 73%，再由趾端支撑 2%。蒙皮测试覆盖固定动作和过渡帧，不保证所有交互下的每一对三角面都没有接触。
