# 🚗 Smart Garage 3D — محاكاة جراج السيارات الذكي

مشروع **Computer Graphics** معمول بـ **WebGL2 خام** و **GLSL** مكتوب باليد — من غير Three.js ولا Babylon ولا أي مكتبة 3D.
كل الأشكال (الجراج، العربيات، الشجر، المباني) وكل الخامات (طوب، أسفلت، أرضية لامعة…) **متولدة بالكود** — مفيش ولا صورة ولا موديل خارجي.

## ▶ التشغيل
1. حط `index.html` و `style.css` و `script.js` في **نفس الفولدر**.
2. افتح `index.html` بأي متصفح حديث (Chrome / Edge / Firefox) بيدعم **WebGL2**.
3. (اختياري) `files.html` صفحة فيها روابط تحميل الملفات.

> الإعدادات (الجودة / الصوت) بتتحفظ في `localStorage`. لو الجهاز تقيل، المشروع بينزّل الجودة لوحده.

---

## 🎯 فكرة المشروع
جراج فيه **6 أماكن ركن** + بوابة دخول (Barrier) + باب رول أوتوماتيك، و **4 عربيات** (سيدان، SUV، رياضية، بيك أب).
تقدر تسوق أي عربية بنفسك، أو تخليها **تركن لوحدها**: العربية بتحسب مسار ناعم، تقف عند البوابة لحد ما تتفتح، تستنى الباب، تدخل وتركن في أقرب مكان فاضي — والباب بيقفل لوحده بعد ما تعدي.

### المميزات
- باب جراج **شرايح بتتلف على أسطوانة** + حساس أمان (لو في عربية تحته يرجع يفتح).
- بوابة بذراع أحمر وأبيض + كشك بشاشة بتسجل الدخول والخروج.
- لوحة معلومات جوه الجراج بتعرض الأماكن الفاضية (Canvas → Texture) + LED فوق كل مكان (أخضر/أصفر/أحمر).
- دورة **يوم وليل** كاملة: شمس، غروب، قمر، نجوم، سحاب، شبابيك المدينة بتنور بالليل.
- **مطر** بيبلّل الأسفلت فيبان عليه انعكاس + صوت مطر.
- **حساسات ركن** (صوت بيب + أقواس 3D + شريط في الـ HUD).
- 5 كاميرات: حرة، تتبع، جوه العربية، من فوق، **كاميرا مراقبة** بفلتر أبيض وأسود.
- أصوات كلها متولدة بـ **Web Audio** (موتور، كلاكس، تصادم، موتور الباب، مطر).
- خريطة مصغرة، عداد سرعة وفتيس، FPS + عدد الـ draw calls والمثلثات.
- أوضاع شرح للمناقشة: **Wireframe**، **Normals**، **Bounding Boxes**، **مسارات الركن الذاتي**.
- يشتغل على الموبايل (Joystick + لمس + Pinch zoom).

---

## 🧠 مفاهيم الجرافيكس وفين في الكود (`script.js`)

| # | المفهوم | فين في الكود |
|---|---------|--------------|
| 1 | Transformations (Translate / Rotate / Scale) | `M4.translate` · `M4.rotX/Y/Z` · `M4.scale` · `M4.trs` |
| 2 | View Matrix + Perspective Projection | `M4.lookAt` · `M4.perspective` · `render()` |
| 3 | Orthographic Projection (للظل) | `M4.ortho` · `renderShadowPass()` |
| 4 | Scene Graph هرمي | `class Node` (`World = Parent.World × Local`) · `Car.build()` |
| 5 | إضاءة Blinn-Phong (Ambient + Diffuse + Specular) | `MAIN_FS` → `shade()` |
| 6 | Directional + Point (Attenuation) + Spot (Cone) | `MAIN_FS` · `collectLights()` |
| 7 | Shadow Mapping + PCF | `createShadowTarget()` · `SHADOW_VS` · `shadowFactor()` |
| 8 | Procedural Textures + Bump Mapping | `MAIN_FS` (طوب / أسفلت / خرسانة) · `perturbNormal()` · `fbm()` |
| 9 | Planar Reflection | `render()` → `M4.scale(1,-1,1)` + `renderScenePass(..., isRefl)` |
| 10 | Alpha Blending + ترتيب الشفاف | `renderScenePass()` → `transp.sort(...)` |
| 11 | Fog (Exponential²) | `MAIN_FS` → `fogF` |
| 12 | Post-processing: Bloom + ACES + Vignette + FXAA | `BRIGHT_FS` · `BLUR_FS` · `COMPOSITE_FS` · `FXAA_FS` |
| 13 | Framebuffers / Render-to-Texture (HDR) | `createTarget()` · `buildTargets()` |
| 14 | Catmull-Rom Splines | `catmull()` · `class Path` (Arc-length LUT) |
| 15 | Ray Casting / Picking | `pickCar()` (Slab test) |
| 16 | Collision Detection: OBB + SAT | `obbOverlap()` · `collides()` |
| 17 | Particle System | `class Particles` (دخان، شرار، غبار) · `updateRain()` |
| 18 | Instancing | `uploadMesh(geo, instances)` (الشجر، الكاوتش، البراميل) |
| 19 | Static Batching | `class StaticBuilder` |
| 20 | Frustum Culling | `frustumPlanes()` · `sphereVisible()` |
| 21 | Procedural Sky | `SKY_FS` |
| 22 | Bicycle Model (فيزياء العربية) | `Car.updateManual()` · `Car.integrate()` |
| 23 | Animation Loop + deltaTime | `frame()` |
| 24 | Canvas → Texture | `makeCanvasTex()` · `drawBoards()` |

### ترتيب الرسم في كل فريم (Render Pipeline)
1. **Shadow Pass** — نرسم العمق من عين الشمس/القمر (Ortho) في Depth Texture.
2. **Reflection Pass** — نرسم المشهد مقلوب على محور Y في Texture (للأرضية والأسفلت المبلول).
3. **Scene Pass** — السما، بعدين الأجسام المعتمة، بعدين الشفافة (من البعيد للقريب)، بعدين الجزيئات — كله في Framebuffer **HDR (RGBA16F)**.
4. **Bloom** — Bright pass ← Gaussian blur أفقي/رأسي (ping-pong) بنص الدقة.
5. **Composite** — Bloom + Exposure + **ACES Tone Mapping** + Vignette + فلتر CCTV + Gamma.
6. **FXAA** — تنعيم الحواف وعرض النتيجة على الشاشة.

---

## 🎮 التحكم

| المفتاح | الوظيفة |
|---------|---------|
| `W` `A` `S` `D` / الأسهم | القيادة |
| `Space` | فرامل |
| `1` `2` `3` `4` / `Tab` | اختيار العربية |
| `P` | ركن ذاتي |
| `L` | الفوانيس |
| `H` | كلاكس |
| `O` | فتح / قفل باب الجراج |
| `G` | رفع / خفض البوابة |
| `C` | تغيير الكاميرا |
| `R` | إعادة ضبط الكاميرا |
| `T` | تشغيل / إيقاف الوقت التلقائي |
| `F` | ملء الشاشة |
| `Esc` | إيقاف مؤقت |
| `/` أو `F1` | الاختصارات |
| الماوس | سحب = لف الكاميرا · عجلة = زووم · كليك على عربية = اختيارها |

---

## 🎓 أسئلة متوقعة في المناقشة

**س: ليه WebGL2 خام ومش Three.js؟**
ج: عشان نطبّق المفاهيم بنفسنا: المصفوفات، الـ Shaders، الإضاءة، الظلال، الـ Framebuffers — كل ده مكتوب في الكود ومش مستخبي جوه مكتبة.

**س: إيه الفرق بين Phong و Blinn-Phong؟**
ج: Phong بيحسب `R·V` (اتجاه الانعكاس مع اتجاه العين)، Blinn-Phong بيستخدم **Half vector** `H = normalize(L + V)` ويحسب `N·H` — أسرع وأحسن شكلاً في الزوايا الواسعة.

**س: ليه بنضرب الـ Normal في Normal Matrix مش في Model Matrix؟**
ج: لو في Scale غير متساوي الـ Normal هيبوظ ومش هيفضل عمودي على السطح. الحل `(M⁻¹)ᵀ` — موجودة في `M4.normal3` وفي الـ Vertex Shader `transpose(inverse(mat3(M)))`.

**س: الـ Shadow Mapping بيشتغل إزاي؟**
ج: مرحلتين: (1) نرسم المشهد من عين الضوء ونحفظ العمق بس. (2) وإحنا بنرسم عادي، نحوّل كل بكسل لإحداثيات الضوء ونقارن عمقه بالمحفوظ — لو أبعد يبقى في ظل. استخدمنا `sampler2DShadow` (Hardware compare) و **PCF** (متوسط عينات حوالين البكسل) عشان الحواف تبقى ناعمة، و **bias + normal offset + polygonOffset** عشان نمنع Shadow Acne.

**س: ليه Orthographic للظل؟**
ج: لأن الشمس ضوء اتجاهي (أشعة متوازية)، فمفيش منظور.

**س: الانعكاس على الأرض معمول إزاي؟**
ج: **Planar Reflection** — بنرسم المشهد تاني بعد ما نضرب في `scale(1,-1,1)` (مرآة حوالين y=0) في Texture، وبعدين الأرضية بتقرا منها بإحداثيات الشاشة `gl_FragCoord / viewport` ونخلطها حسب **Fresnel**.

**س: إيه هو HDR و Tone Mapping؟**
ج: بنرسم في Texture من نوع Float (`RGBA16F`) عشان القيم تعدي 1.0 (اللمبات والشمس). بعدين **ACES** بيضغط القيم دي لمدى الشاشة بشكل سينمائي، و Bloom بياخد الأجزاء اللي أعلى من حد معين ويعملها Blur.

**س: الـ Bloom ليه Separable Blur؟**
ج: Gaussian ثنائي الأبعاد N×N عينة = تقيل. نقسمه لـ Blur أفقي وبعده رأسي = 2N بس، بنفس النتيجة.

**س: الـ Scene Graph فايدته إيه؟**
ج: كل Node ليه مصفوفة محلية، والعالمية = مصفوفة الأب × المحلية. العجلة بنت `spin` بنت `pivot` بنت العربية — فلما العربية تتحرك العجل بيتحرك معاها، والدريكسيون بيلف الـ pivot، والسرعة بتلف الـ spin.

**س: العربية بتتحرك بفيزياء إيه؟**
ج: **Bicycle Model**: معدل الدوران = `v / L × tan(δ)` (السرعة ÷ المسافة بين الكوتشين × ظل زاوية الدريكسيون). فالعربية مبتلفش في مكانها زي الدبابة.

**س: الركن الذاتي بيمشي على إيه؟**
ج: نقط مفتاحية بتتوصل بـ **Catmull-Rom Spline** (منحنى بيعدي على كل النقط). بنعمل جدول **Arc-length** عشان السرعة تبقى ثابتة على طول المنحنى، وزاوية العربية = اتجاه المماس (+180° لو بترجع لورا). وفيه "Gates" — العربية بتقف لحد ما البوابة أو الباب يتفتح.

**س: التصادم بيتحسب إزاي؟**
ج: كل عربية **OBB** (صندوق مايل). استخدمنا **Separating Axis Theorem**: لو لقينا محور واحد الإسقاطين عليه مش متداخلين → مفيش تصادم. في 2D محتاجين 4 محاور بس (2 لكل صندوق).

**س: الـ Picking بالماوس؟**
ج: بنحوّل مكان الماوس من الشاشة لـ NDC، ونضربه في `inverse(ViewProj)` عشان نطلع شعاع في العالم، وبعدين نحوّله لإحداثيات كل عربية ونعمل **Slab test** مع الـ AABB بتاعها، وناخد أقرب واحدة.

**س: إيه هو Instancing و Batching؟**
ج: **Instancing**: شكل واحد (شجرة مثلاً) بيترسم مرات كتير في draw call واحد، وكل نسخة ليها مصفوفة ولون (`vertexAttribDivisor = 1`). **Batching**: كل الأشكال الثابتة اللي ليها نفس الخامة بندمجها في Mesh واحد. الاتنين بيقللوا الـ draw calls جداً (شوف رقمها في عداد الـ FPS).

**س: Frustum Culling؟**
ج: بنطلع 6 مستويات (يمين/شمال/فوق/تحت/قريب/بعيد) من مصفوفة ViewProj، وأي جسم الـ Bounding Sphere بتاعه برا أي مستوى مش بنرسمه أصلاً.

**س: الخامات الإجرائية معمولة إزاي؟**
ج: في الـ Fragment Shader بنستخدم دوال **Hash / Value Noise / fBm** على إحداثيات العالم: الطوب = شبكة بإزاحة كل صف + لون عشوائي لكل طوبة + Bump للمونة، الأسفلت = fBm + بِرَك بتلمع لما الأرض تتبل.

**س: الـ Bump Mapping من غير Normal Map؟**
ج: `perturbNormal()` بتستخدم `dFdx/dFdy` (المشتقات بين البكسلات) على الارتفاع الإجرائي عشان تميّل الـ Normal — ده بيدي إحساس بالعمق من غير أي هندسة زيادة.

**س: الشفافية ليه محتاجة ترتيب؟**
ج: مع Alpha Blending لازم نرسم البعيد الأول عشان القريب يتخلط فوقه صح، وبنقفل الكتابة في الـ Depth Buffer للشفاف.

**س: لو المتصفح مش بيدعم WebGL2؟**
ج: بتظهر رسالة واضحة بدل شاشة سودا. ولو `EXT_color_buffer_float` مش موجود بنرجع لـ RGBA8 تلقائياً.

---

## 📁 الملفات
```
index.html   ← هيكل الصفحة والواجهة
style.css    ← التصميم (RTL + Dark theme + موبايل)
script.js    ← المحرك كله (Shaders + Geometry + Physics + Camera + Audio + UI)
files.html   ← صفحة تحميل الملفات
README.md    ← الملف ده
```
