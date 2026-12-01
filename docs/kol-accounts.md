# Trendbeak 关注账号池

D1 的 `kol_account` 是线上名单。每个 X handle 一条记录，保留运营设定的展示昵称和当前头像。`0007_kol_accounts.sql` 新建账号表并保留原有六张头像，不修改历史观点。在发布前，先对目标 D1 应用此迁移。

Grok 沿用原观点任务。在同一轮独立处理头像，头像失败不影响观点：
1. 读取 `GET https://trendbeak.com/api/opinions/accounts`。缺头像优先补；有头像的账号每天最多检查一次，包括没有新帖的日子。
2. 按 handle 核对 X 用户资料的 `profile_image_url`。查不到、是默认图或不属于该账号就跳过；不要用封面、帖子图片或猜测的 URL。若资料返回的地址与账号池一致，不调用写入接口。
3. 只对新头像或变化项，在已授权的 Mac 上运行 `node scripts/kol-avatar-sync.mjs <handle> <avatarUrl>`。命令调用 `POST /api/opinions/avatars`，只读取本机凭据文件或 `KOL_AVATAR_TOKEN` 环境变量，不在命令参数或日志里传凭据。该密钥无观点写入和 Cloudflare 管理权限。
4. `updated: false` 表示无需写入；`updated: true` 时首次用官网的观点接口和图片地址回读验证。遇到错误保留旧图，下轮再试，不在聊天里逐条回传头像。

网站通过既有观点接口拿到头像版本，从 Trendbeak 同域加载图片；缺图和坏图回退到昵称首字。账号更新不修改观点，也不需要重新发布。
