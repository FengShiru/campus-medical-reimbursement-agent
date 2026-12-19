# 校医报销助手

源码仓库：https://github.com/FengShiru/campus-medical-reimbursement-agent 。本仓库已公开，任何人均可直接访问和下载，无需登录或申请权限。

为中关村校区学生提供报销前的材料准备、费用风险提示与补件管理。支持普通门诊、急诊、实习、休学及住院等情形。预检不等于正式审批，也不会自动投递或打款。

## 推荐启动：Docker（Windows / macOS / Linux）

1. 安装并启动[Docker](https://docs.docker.com/get-started/get-docker/)。
2. 在GitHub仓库点击 **Code → Download ZIP**，完整解压。不要只下载HTML文件。
3. 在包含README和compose.yaml的目录打开终端，运行：

```sh
docker compose up --build
```

4. 浏览器打开 http://127.0.0.1:8765/ 。课堂模拟案例：http://127.0.0.1:8765/classroom.html 。
5. 停止服务：

```sh
docker compose down
```

首次构建需要联网下载镜像和依赖。Docker方案包含Node、Python和Tesseract中英文识别组件；端口仅发布到本机。不同架构由Docker选择相应镜像，仍受设备及Docker支持范围影响。

## 不使用Docker

安装Python 3.11+和Node.js 20+，进入app目录：

```sh
python3 launch_cross_platform.py
```

Windows可使用 `python launch_cross_platform.py`。首次会建立本地Python环境并安装依赖。macOS/Linux若需要图片或扫描PDF识别，还需安装[Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html)及 `chi_sim` 简体中文语言包。缺少OCR时仍可查看原件、手动补充和预检。

## 如何使用

- 不配置API也能填写、上传、识别、规则预检、保存记录和管理补件。
- 对话区展开“对话设置”，选择平台、填写自己的密钥和模型ID，设置解锁口令。
- 密钥加密保存在当前浏览器，不能提交到GitHub。配置/解锁不代表接口已验证有效，模型使用需自行承担相应平台费用。
- 上传后核对材料类型、清晰度、医院、日期和金额。OCR失败不算识别成功。
- 费用名称不清时，可在“核对费用项目”逐行手动填写，再确认、预检。
- 同笔费用的票据与明细使用同一个费用组号。
- 保存的记录和密钥不会自动同步到其他电脑；附件原件需自行保管。

## 正常与异常案例

A01：普通门诊基础材料已核对。预期缺件0项，转诊次数仍需人工核实。
A02：只把同一收费票据改为待核对。预期转为待补材料，不能沿用已完成状态。
B01—B04：挂号、特需、体检、美容费用提示。仅供核对，不直接拒付或扣减整张发票。

课堂入口中的材料、金额、确认状态均为虚构的预置测试值，不是凭证验真。

## 测试

安装锁定依赖并使用本机Node后，在app目录执行：

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

当前Windows实际启动/PDF/OCR已验证，非WindowsOCR适配器有模拟测试。本机无Docker，尚未完成Docker构建或Mac/Linux实体实测；不将源码支持写成所有设备已实测通过。

## GitHub托管与在线访问

GitHub用于源码、文档、版本和下载。GitHub Pages只能用于静态介绍页/报告，不能直接运行本项目Python服务。
如果希望别人只打开网址就能使用，需要另行部署后端、HTTPS和多用户隔离；当前服务器仅按本机运行设计，本仓库不表示已发布公网服务。

## 发布前检查

仓库应保留app、compose.yaml、规则PDF与README。不要上传真实病历、发票、密钥、.env、本机运行环境或浏览器数据。当前仓库为公开仓库。



## 测试数据与上传范围

测试目录中的图像、PDF及标注数据为模拟测试夹具，不能用于真实报销。历史测试脚本可能依赖开发期材料目录；上方列出的单元测试为当前源码的离线验证入口。仓库不包含个人API密钥、真实就医附件、浏览器记录或本机Python/Node运行环境。

