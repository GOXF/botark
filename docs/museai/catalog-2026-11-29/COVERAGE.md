# 回复形态逐项覆盖（本轮更新）

35 个渲染类型，16 个有真样本，19 个仅源码。不是 35 个独立接口；fallback 是客户端类型，peloton_classes 有包装条件。

| kind | 覆盖 | 样本 | 限制/观察 |
|---|---|---|---|
| html | runtime_sample_captured | [JSON](../prior-protocol/samples/html.history.json) [JSON](../prior-protocol/samples/html.live.json) | 原始HTML由隔离iframe呈现；交互还有iframe桥，不是普通文本。 |
| file | runtime_sample_captured | [JSON](../prior-protocol/samples/file.history.json) [JSON](../prior-protocol/samples/file.live.json) | 媒体描述路径须sandbox://workspace/；PPTX可只是file，不能据扩展名认作slides。 |
| image | runtime_sample_captured | [JSON](../prior-protocol/samples/image.history.json) [JSON](../prior-protocol/samples/image.live.json) | 数组1–12个；与image_options不是同一种卡。 |
| video | runtime_sample_captured | [JSON](../prior-protocol/samples/video.history.json) [JSON](../prior-protocol/samples/video.live.json) | 数组1–12个；原始文件与预览媒体资源可能不同。 |
| audio | runtime_sample_captured | [JSON](../prior-protocol/samples/audio.live.json) | 与voice_options试听及语音通话不是同一种形态。 |
| slides | code_only |  | 当前源码要求有效deck媒体描述和非空slug；本次生成PPTX实际只返回file。 |
| local_map | code_only |  | typed_data元素含rich_place/marker；此次未拿到可验证地点ID和坐标，未实测。 |
| marketplace_map | code_only |  | 元素为marketplace_listing；源码校验listing_id/name/url及可选坐标、图片。 |
| option | runtime_sample_captured | [JSON](../prior-protocol/samples/option.history.json) [JSON](../prior-protocol/samples/option.live.json) | 可嵌入delta.text_append.widgets；选中状态selectedText。 |
| image_options | runtime_sample_captured | [JSON](../prior-protocol/samples/image_options.history.json) [JSON](../prior-protocol/samples/image_options.live.json) | 单选/多选；本次实测单选；索引零基，展示编号一基。 |
| shopping_cart | code_only |  | 没有为抓包加购或下单；此项只是字段解析源码与路由。 |
| shopping_results | runtime_sample_captured | [JSON](../prior-protocol/samples/shopping_results.live.json) | 真实候选卡已收到；不执行购买或加购。 |
| shopping_results_v2 | code_only |  | 同一核心products解码器；不把v1样本当v2。 |
| idea | runtime_sample_captured | [JSON](../reply-shapes/idea.live.json) | 本轮从真实 api.idea-cards.list 获得已有点子 ID，展示原生 idea 卡并捕获 delta.presentation；只展示、未执行。上轮“没有点子”是助手当时回答，不是服务端或前端不支持。 |
| letter | code_only |  | content.type必须briefing；不是任意邮件草稿。工具未能创建新感谢信letter卡。 |
| space_proposal | code_only |  | wire data按proposal对象透传；没有批准提案或创建空间。 |
| space_build_completed | code_only |  | wire data按spaceBuildCompleted对象透传；未为抓包构建空间。 |
| avatar_share | runtime_sample_captured | [JSON](../prior-protocol/samples/avatar_share.live.json) | 已展示卡片；未点击分享按钮或向其他人发送。 |
| text_with_button | code_only |  | 按钮结构由eg/eh解析；没有为了覆盖随意执行按钮副作用。 |
| complimentary_subscription | code_only |  | 复用带按钮文字解析，另限制buttonUrl为空；不领取或升级订阅。 |
| generic_list | runtime_sample_captured | [JSON](../prior-protocol/samples/generic_list.history.json) [JSON](../prior-protocol/samples/generic_list.live.json) | 行type含generic/calendar/email/flight/file/link/send_message；租车可嵌在generic行car_rental_data。 |
| internal_link_action_card | history_sample_captured | [JSON](../prior-protocol/samples/internal_link_action_card.history.json) | 历史样本已抓，所有动作URL额外替换AUTH_URL；未操作授权、凭据、账号连接或旅客资料。 |
| external_link | history_sample_captured | [JSON](../prior-protocol/samples/external_link.history.json) | 源码限https；历史样本已抓，不代表目标站业务接口已验证。 |
| professional_consent | code_only |  | schema_version=1，tool_family为ads/mso；不替用户授予权限。 |
| browser_task | runtime_sample_captured | [JSON](../prior-protocol/samples/browser_task.history.json) [JSON](../prior-protocol/samples/browser_task.live.json) | 同id持续更新；browser_activity是旧别名；data.version不必随更新递增。 |
| phone_call | code_only |  | 源数据透传phoneCall并要求phone_call_id；没有拨打真实电话。 |
| navigation | history_sample_captured | [JSON](../prior-protocol/samples/navigation.history.json) | 主要是前端导航指令；不等同一个独立后端回复接口。 |
| idea_group | code_only |  | 本轮给出现有两个点子 ID 后仍未生成原生点子组；助手表示当前只有单个 idea 展示工具。不等于网页不支持该渲染类型。 |
| voice_options | runtime_sample_captured | [JSON](../prior-protocol/samples/voice_options.live.json) | 已抓声音卡、3条试听预热请求；点击试听可复用缓存。未点击使用这个语音。 |
| peloton_classes | code_only |  | 须由json/native_widget/peloton_classes/version=1包装；直接wire kind=peloton_classes走fallback。 |
| fallback | code_only |  | 客户端合成的render kind，不是普通服务器原生卡；未知类型/不支持客户端/校验失败可能进入此分支。 |
| hotel_results | code_only |  | 旧版decoder期待Expedia provider；本账号本次未拿到原生酒店卡。 |
| hotel_results_v2 | code_only |  | 独立provider校验；搜索未触发native，不把浏览器任务当酒店卡。 |
| shared_space | code_only |  | version=1；没有创建、分享、加入空间。 |
| pairing_launcher | code_only |  | action invite/accept/confirm；没有发邀请、接受邀请或建立信任关系。 |