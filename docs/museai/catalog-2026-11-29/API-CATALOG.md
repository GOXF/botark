# Muse API 详细目录

**内部协议快照，不是公开稳定 SDK。先看 scope.md；451 条 RPC 映射不等于 451 次验证。**

## 传输与参数规则
- RPC 是网页已鉴权 transport.sendRequest(method, params, options) 的名称；registry 的 path 是网关/服务逻辑路径，不能直接当 muse.ai 普通 HTTP 路由。noiseOnly/service/channel/connectionClass 原值保留。没有提供 Cookie、token 或握手实现。
- 客户端按路径模板消费并删除 path 参数；缺参数抛 HttpRoutePathParamError。普通参数 encodeURIComponent，通配参数按 / 分段编码。GET 剩余参数转 query：null/undefined 略过，数组重复同名 key，对象 JSON.stringify；非 GET 通常 JSON.stringify 剩余 params，requestBody=empty 则空体。源码在 source/ 三份摘录；不是服务端完整校验规范。
- 静态参数只证明该调用点字面量的字段；未解析 spread/expression 明列。server_required 一律未知，除非只陈述已观察错误；不要把 UI maxlength=200 说成服务端长度限制。
- streamMode=subscription/records、二进制 responseType、media channel、Range、request/idle 超时保留原值；没有显式值时不是“无限”，而是默认未知。fs.raw 的 1/0 保留为 unresolved_expressions。
- 回复流遵循 chat.subscribe；delta.presentation 和 widgets 数组都要处理。历史 event_name/payload 与实时 event/payload 外层不同。同 ID 卡片更新、序号域、锚点和媒体规则见 reply-shapes/ 与 prior-protocol/。

## 证据层级
observed_success=当前/前序原始记录观察到 2xx；observed_error_only=仅失败；prior_helper_success=只留有前序已解包函数返回；static_only=只有客户端源码。敏感方法只记录状态/类型，不交付正文；“观察到”可能是网页自动请求或订阅重放，不代表主动执行测试。

## RPC 模块索引
| 前缀 | 条数 | JSON |
|---|---:|---|
| ac_oauth | 1 | [模块](rpc-endpoints.json) |
| activity | 4 | [模块](rpc-endpoints.json) |
| ads | 1 | [模块](rpc-endpoints.json) |
| announcements | 2 | [模块](rpc-endpoints.json) |
| api | 9 | [模块](rpc-endpoints.json) |
| api_key_auth | 1 | [模块](rpc-endpoints.json) |
| appeals | 2 | [模块](rpc-endpoints.json) |
| artifacts | 11 | [模块](rpc-endpoints.json) |
| avatar | 2 | [模块](rpc-endpoints.json) |
| bootstrap | 1 | [模块](rpc-endpoints.json) |
| browser | 8 | [模块](rpc-endpoints.json) |
| browser_activity | 1 | [模块](rpc-endpoints.json) |
| browser_stream | 1 | [模块](rpc-endpoints.json) |
| browser_task | 14 | [模块](rpc-endpoints.json) |
| bug_report_logs | 2 | [模块](rpc-endpoints.json) |
| channels | 3 | [模块](rpc-endpoints.json) |
| chat | 16 | [模块](rpc-endpoints.json) |
| chats | 1 | [模块](rpc-endpoints.json) |
| check | 1 | [模块](rpc-endpoints.json) |
| client | 3 | [模块](rpc-endpoints.json) |
| computer | 3 | [模块](rpc-endpoints.json) |
| config | 2 | [模块](rpc-endpoints.json) |
| connection | 1 | [模块](rpc-endpoints.json) |
| connectors | 18 | [模块](rpc-endpoints.json) |
| consent_auth | 1 | [模块](rpc-endpoints.json) |
| credentials | 11 | [模块](rpc-endpoints.json) |
| custom_connectors | 3 | [模块](rpc-endpoints.json) |
| dyi | 1 | [模块](rpc-endpoints.json) |
| egress | 21 | [模块](rpc-endpoints.json) |
| email | 19 | [模块](rpc-endpoints.json) |
| feed | 16 | [模块](rpc-endpoints.json) |
| foa | 1 | [模块](rpc-endpoints.json) |
| foa_auth | 1 | [模块](rpc-endpoints.json) |
| fs | 15 | [模块](rpc-endpoints.json) |
| git | 2 | [模块](rpc-endpoints.json) |
| github | 1 | [模块](rpc-endpoints.json) |
| goal_prompt | 1 | [模块](rpc-endpoints.json) |
| goals | 6 | [模块](rpc-endpoints.json) |
| home_link_bug_reports | 1 | [模块](rpc-endpoints.json) |
| hotels | 3 | [模块](rpc-endpoints.json) |
| idea-cards | 1 | [模块](rpc-endpoints.json) |
| identity | 2 | [模块](rpc-endpoints.json) |
| iframe | 1 | [模块](rpc-endpoints.json) |
| invite | 2 | [模块](rpc-endpoints.json) |
| link_preview | 1 | [模块](rpc-endpoints.json) |
| memory | 4 | [模块](rpc-endpoints.json) |
| messenger | 2 | [模块](rpc-endpoints.json) |
| messenger-read | 1 | [模块](rpc-endpoints.json) |
| messenger_companion | 1 | [模块](rpc-endpoints.json) |
| model | 2 | [模块](rpc-endpoints.json) |
| navigation | 5 | [模块](rpc-endpoints.json) |
| node | 6 | [模块](rpc-endpoints.json) |
| nodes | 3 | [模块](rpc-endpoints.json) |
| oauth | 1 | [模块](rpc-endpoints.json) |
| onboarding | 9 | [模块](rpc-endpoints.json) |
| peerSpaces | 14 | [模块](rpc-endpoints.json) |
| peers | 38 | [模块](rpc-endpoints.json) |
| permissions | 3 | [模块](rpc-endpoints.json) |
| phone_call | 2 | [模块](rpc-endpoints.json) |
| pin | 2 | [模块](rpc-endpoints.json) |
| podcasts | 4 | [模块](rpc-endpoints.json) |
| product_improvements | 2 | [模块](rpc-endpoints.json) |
| professional_consent | 1 | [模块](rpc-endpoints.json) |
| reactions | 1 | [模块](rpc-endpoints.json) |
| redteam | 4 | [模块](rpc-endpoints.json) |
| rv_migration | 1 | [模块](rpc-endpoints.json) |
| saved | 3 | [模块](rpc-endpoints.json) |
| search | 2 | [模块](rpc-endpoints.json) |
| session | 7 | [模块](rpc-endpoints.json) |
| sessions | 2 | [模块](rpc-endpoints.json) |
| shared_agents | 15 | [模块](rpc-endpoints.json) |
| shared_space | 1 | [模块](rpc-endpoints.json) |
| sharing | 2 | [模块](rpc-endpoints.json) |
| shopping | 4 | [模块](rpc-endpoints.json) |
| skills | 3 | [模块](rpc-endpoints.json) |
| spaces | 30 | [模块](rpc-endpoints.json) |
| ssh | 2 | [模块](rpc-endpoints.json) |
| subagents | 2 | [模块](rpc-endpoints.json) |
| subscription | 2 | [模块](rpc-endpoints.json) |
| tasks | 7 | [模块](rpc-endpoints.json) |
| theme | 1 | [模块](rpc-endpoints.json) |
| travelers | 4 | [模块](rpc-endpoints.json) |
| username_password_auth | 1 | [模块](rpc-endpoints.json) |
| vault | 1 | [模块](rpc-endpoints.json) |
| vm | 2 | [模块](rpc-endpoints.json) |
| vm_migrations | 1 | [模块](rpc-endpoints.json) |
| voice | 25 | [模块](rpc-endpoints.json) |
| wallet | 3 | [模块](rpc-endpoints.json) |
| whatsapp | 2 | [模块](rpc-endpoints.json) |
| whatsapp_companion | 2 | [模块](rpc-endpoints.json) |
| widgets | 3 | [模块](rpc-endpoints.json) |

## ac_oauth

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| ac_oauth.callback | POST | /ac_oauth/callback | UNKNOWN | static_only |

## activity

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| activity.list | GET | /activity | limit, before, capabilities | observed_success 200 |
| activity.get | GET | /activity/{id} | id | static_only |
| activity.goal_actions | GET | /activity/goals/{goal_id}/actions | goal_id, limit | observed_success 200 |
| activity.subscribe | POST | /activity/subscribe | capabilities | observed_success 200 |

## ads

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| ads.details | GET | /api/ads/details | type, id, account_id, section, hierarchy_child_ids | static_only |

## announcements

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| announcements.get | GET | /announcements | capabilities | static_only |
| announcements.seen | POST | /announcements/seen | type | static_only |

## api

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| api.idea-cards.list | GET | /api/idea-cards | pageSize, iconPalette | observed_success 200 |
| api.ideas.reset | POST | /api/ideas/reset | UNKNOWN | static_only |
| api.ideas.engagement | POST | /api/ideas/{id}/engagement | id, event_type, surface, metadata | observed_success 200 |
| api.ideas.feedback | POST | /api/ideas/{id}/feedback | id, feedback, reason, metadata | static_only |
| api.idea-cards.detail | GET | /api/idea-cards/{ideaCardId} | ideaCardId, iconPalette | observed_success 200 |
| api.idea-cards.execute | POST | /api/idea-cards/{ideaCardId}/execute | ideaCardId, mode, itemIds, session_id | static_only |
| api.idea-cards.share | POST | /api/idea-cards/{ideaCardId}/share | ideaCardId, expectedPreviewRevision | static_only |
| api.idea-cards.share-preview | GET | /api/idea-cards/{ideaCardId}/share-preview | ideaCardId | static_only |
| api.idea-cards.debug | GET | /api/idea-cards/{ideaCardId}/debug | ideaCardId | static_only |

## api_key_auth

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| api_key_auth.callback | POST | /api_key_auth/callback | provider, key, session_id | static_only |

## appeals

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| appeals.packet | GET | /api/safety-appeals/file | UNKNOWN | static_only |
| appeals.submit | POST | /api/safety-appeals | sha256, additional_info | static_only |

## artifacts

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| artifacts.share | POST | /artifacts/share | UNKNOWN | static_only |
| artifacts.remove | POST | /artifacts/remove | project_dir | static_only |
| artifacts.fetch_url | GET | /artifacts/fetch_url | project_dir | static_only |
| artifacts.list | GET | /api/artifacts | UNKNOWN | observed_success 200 |
| artifacts.pin | POST | /api/artifacts/pin | UNKNOWN | static_only |
| artifacts.slides.rebuild | POST | /api/artifacts/slides/rebuild | project_dir | static_only |
| artifacts.save | POST | /api/artifacts/save | shortcode | static_only |
| artifacts.participation.get | GET | /api/artifacts/participation | shortcode | static_only |
| artifacts.participation.update | POST | /api/artifacts/participation | shortcode | static_only |
| artifacts.placement.set | POST | /api/artifacts/placement | artifact_ref, space_id, placement | static_only |
| artifacts.subscribe | POST | /api/artifacts/subscribe | collection, sort, placement | observed_success 200 |

## avatar

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| avatar.videos | GET | /avatar/videos | kind | static_only |
| avatar.assets | GET | /avatar/assets | UNKNOWN | observed_success 200 |

## bootstrap

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| bootstrap.reset | POST | /bootstrap/reset | UNKNOWN | static_only |

## browser

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| browser.debug_access.get | GET | /api/browser/debug-access | UNKNOWN | static_only |
| browser.lease_overrides.get | GET | /api/browser/lease-overrides | UNKNOWN | static_only |
| browser.lease_overrides.set | PATCH | /api/browser/lease-overrides | egress_profile, location, timezone, locale | static_only |
| browser.lease_overrides.release | POST | /api/browser/lease-overrides/release | UNKNOWN | static_only |
| browser.lease | POST | /api/browser/lease | lease_id | static_only |
| browser.cookies.clear | POST | /api/browser/cookies/clear | confirm, restart_tasks | static_only |
| browser.local_testing.get | GET | /api/browser/local-testing | UNKNOWN | static_only |
| browser.local_testing.set | PATCH | /api/browser/local-testing | enabled | static_only |

## browser_activity

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| browser_activity.snapshot | GET | /api/browser-activity/actions/{action_id}/snapshot | action_id | static_only |

## browser_stream

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| browser_stream.attach | POST | /api/browser-task/{task_id}/websockify?mode=attach | task_id | static_only |

## browser_task

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| browser_task.get | GET | /api/browser-task/{task_id} | task_id | observed_success 200 |
| browser_task.clipboard.readiness | POST | /api/browser-task/{task_id}/clipboard/readiness | task_id | static_only |
| browser_task.clipboard.copy | POST | /api/browser-task/{task_id}/clipboard/copy | task_id | static_only |
| browser_task.clipboard.paste | POST | /api/browser-task/{task_id}/clipboard/paste | task_id | static_only |
| browser_task.takeover | POST | /api/browser-task/{task_id}/takeover | task_id, viewer | static_only |
| browser_task.present | POST | /api/browser-task/{task_id}/present | task_id, viewer | observed_success 200 |
| browser_task.viewer | PATCH | /api/browser-task/{task_id}/viewer | task_id, viewer | static_only |
| browser_task.heartbeat | POST | /api/browser-task/{task_id}/heartbeat | task_id | static_only |
| browser_task.close | POST | /api/browser-task/{task_id}/close | task_id | static_only |
| browser_task.release | POST | /api/browser-task/{task_id}/release | task_id, takeover_id | static_only |
| browser_task.stop | POST | /api/browser-task/{task_id}/stop | task_id | static_only |
| browser_task.refresh_environment | POST | /api/browser-task/{task_id}/refresh-environment | task_id, requested_egress_profile | static_only |
| browser_task.end_and_release | POST | /api/browser-task/{task_id}/end-and-release | task_id | static_only |
| browser_task.lease_info | GET | /api/browser-task/{task_id}/lease | task_id | static_only |

## bug_report_logs

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| bug_report_logs.create | POST | /api/debug/bug-report-logs | request_id | static_only |
| bug_report_logs.download | GET | /api/debug/bug-report-logs/{file_id} | file_id | static_only |

## channels

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| channels.status | GET | /channels/status | provider | observed_success 200 |
| channels.link | POST | /channels/link | provider, token, phone_number | static_only |
| channels.unlink | POST | /channels/unlink | provider | static_only |

## chat

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| chat.history | GET | /chat/history | limit, session_id, before_seq, transcript_mode, max_bytes | observed_success 200 |
| chat.mark_seen | POST | /api/chat/{thread_id}/seen | thread_id | observed_success 200 |
| chat.sxs.select | POST | /api/chat/sxs/select | sxs_id, candidate_id | static_only |
| chat.themes | GET | /api/chat/themes | UNKNOWN | observed_success 200 |
| chat.themes.set | POST | /api/chat/themes/set | theme_id | static_only |
| chat.unread_count | GET | /chat/unread-count | UNKNOWN | observed_success 200 |
| chat.poke | POST | /chat/poke | UNKNOWN | static_only |
| chat.history_window | GET | /chat/history-window | UNKNOWN | static_only |
| chat.cancel | POST | /chat/cancel | session_id | static_only |
| chat.delete_turn | POST | /api/chat/delete-turn | UNKNOWN | static_only |
| chat.delete_message | POST | /api/chat/delete-message | UNKNOWN | static_only |
| chat.message_get | GET | /chat/message | message_id | static_only |
| chat.search | GET | /chat/search | query, limit, all_sessions, before_row_id | observed_success 200 |
| chat.stream | POST | /chat/stream | items, node_id, session_id, capabilities, message, timezone, metadata, client_ip, reply_to_target, in_reply_to | observed_success 200 |
| chat.stream_events | POST | /chat/stream-events | message_id, stream_lane, limit, reply_to_message_id | static_only |
| chat.subscribe | POST | /chat/subscribe | after_stream_seq, after_chat_event_seq, capabilities, session_id | observed_success 200 |

## chats

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| chats.warmup | POST | /api/chats/warmup | chat_id, timezone, message_hint_id | observed_success 200 |

## check

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| check | GET | /check | UNKNOWN | static_only |

## client

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| client.runtime_state | POST | /api/client/runtime-state | app_visibility | static_only |
| client.register_capabilities | POST | /client/register-capabilities | UNKNOWN | observed_success 200 |
| client.invoke.result | POST | /client/invoke-result | invoke_id, ok, payload_json, error | static_only |

## computer

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| computer.preview | GET | /api/computer/previews/{task_id}/{sha256} | task_id, sha256 | static_only |
| computer.context | GET | /api/computer/context | UNKNOWN | static_only |
| computer.subscribe | POST | /api/computer/subscribe | UNKNOWN | static_only |

## config

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| config.get | GET | /config | UNKNOWN | static_only |
| config.update | PATCH | /config | content_review, llm | static_only |

## connection

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| connection.ping | POST | /api/ping | presence | observed_success 200 |

## connectors

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| connectors.accounts | GET | /connectors/{id}/accounts | id | static_only |
| connectors.accounts_unlink | POST | /connectors/{id}/accounts/{account_id}/unlink | id, account_id | static_only |
| connectors.accounts_link | POST | /connectors/{id}/accounts/link?capabilities={capabilities} | id, capabilities | static_only |
| connectors.list | GET | /connectors | surface, capabilities, limit, category, q, cursor | observed_success 200 |
| connectors.homepage | GET | /connectors/homepage | preview_limit, capabilities | observed_success 200 |
| connectors.get | GET | /connectors/{id} | id, capabilities | static_only |
| connectors.connect_info | GET | /connectors/{id}/connect/info | id, capabilities | static_only |
| connectors.connect | POST | /connectors/{id}/connect | id, session_id | static_only |
| connectors.permissions | GET | /connectors/{id}/permissions | id | observed_success 200 |
| connectors.scope_link | POST | /connectors/{id}/scopes/{method}/link | id, method | static_only |
| connectors.scope_status | POST | /connectors/{id}/scopes/{method}/status | id, method | static_only |
| connectors.reconnect | POST | /connectors/{id}/reconnect | id, session_id | static_only |
| connectors.accounts_reconnect | POST | /connectors/{id}/accounts/{account_id}/reconnect | id, account_id, session_id | static_only |
| connectors.disconnect | POST | /connectors/{id}/disconnect | id, session_id | static_only |
| connectors.webhooks | GET | /connectors/{id}/webhooks | id | static_only |
| connectors.webhook_setup_start | POST | /connectors/{id}/webhooks/{source_id}/setup | id, source_id | static_only |
| connectors.webhook_setup_retry | POST | /connectors/{id}/webhooks/setups/{binding_id}/retry | id, binding_id | static_only |
| connectors.webhook_setup_cancel | POST | /connectors/{id}/webhooks/setups/{binding_id}/cancel | id, binding_id | static_only |

## consent_auth

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| consent_auth.callback | POST | /consent_auth/callback | provider, session_id | static_only |

## credentials

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| credentials.list | GET | /v1/credentials/list | UNKNOWN | static_only |
| credentials.catalog | GET | /v1/credentials/catalog | credential_type, auth_provider, limit, cursor | observed_success 200 |
| credentials.catalog.details | GET | /v1/credentials/catalog/details | credential_type, id | static_only |
| credentials.catalog.update | POST | /v1/credentials/catalog/update | agent_permission | static_only |
| credentials.catalog.delete | POST | /v1/credentials/catalog/delete | credential_type, id | static_only |
| credentials.register | POST | /v1/credentials/register | UNKNOWN | static_only |
| credentials.capture | POST | /v1/credentials/capture | page_url, idempotency_key, label, fields, lifetime, auth_provider, auth_method, session_id, capture_authorization | static_only |
| credentials.capture.update | PUT | /v1/credentials/capture | page_url, credential_id, lifetime | static_only |
| credentials.capture.external_provider.request | POST | /v1/credentials/capture/external-provider/request | capture_authorization, auth_provider | static_only |
| credentials.capture.external_provider.fulfill | POST | /v1/credentials/capture/external-provider/fulfill | capture_authorization, auth_provider, grant_request | static_only |
| credentials.delete | POST | /v1/credentials/delete | UNKNOWN | static_only |

## custom_connectors

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| custom_connectors.register | POST | /v1/custom-connectors/register | UNKNOWN | static_only |
| custom_connectors.list | POST | /v1/custom-connectors/list | UNKNOWN | static_only |
| custom_connectors.delete | POST | /v1/custom-connectors/delete | UNKNOWN | static_only |

## dyi

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| dyi.export | POST | /api/dyi/export | UNKNOWN | static_only |

## egress

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| egress.approvals | GET | /approvals | UNKNOWN | observed_success 200 |
| egress.approval | GET | /approvals/{approval_id} | approval_id | static_only |
| egress.approval.editable_message | GET | /approvals/{approval_id}/editable-message | approval_id | static_only |
| egress.approval.decide | POST | /approvals/{approval_id}/decide | approval_id, decision, credential_id, always_scope, allow_always_scope, reason, expires_at_ms, notification_channel, expected_message_revision, payment_exit, payment_attempted_wallet | static_only |
| egress.approval.edit_message | POST | /approvals/{approval_id}/edit-message | approval_id | static_only |
| egress.approval.history | GET | /approvals/history | cursor | static_only |
| egress.permissions | GET | /permissions | UNKNOWN | observed_success 200 |
| egress.permissions.hitl | PATCH | /permissions/hitl | UNKNOWN | static_only |
| egress.permissions.hitl.snooze.delete | DELETE | /permissions/hitl/snooze | UNKNOWN | static_only |
| egress.permissions.tproxy | PATCH | /permissions/tproxy | UNKNOWN | static_only |
| egress.permissions.mitm | PATCH | /permissions/mitm | UNKNOWN | static_only |
| egress.permissions.sni_rejection | PATCH | /permissions/sni-rejection | UNKNOWN | static_only |
| egress.permissions.active | GET | /permissions/active | purchase_preapproval, limit, cursor | observed_success 200 |
| egress.permissions.active.update | PATCH | /permissions/active | UNKNOWN | static_only |
| egress.permissions.scoped | GET | /permissions/scopes/{scope_type}/{scope_id} | scope_type, scope_id, connectors | static_only |
| egress.permissions.scoped.update | PATCH | /permissions/scopes/{scope_type}/{scope_id} | scope_type, scope_id, expected_revision, connector, method, mode, display_name | static_only |
| egress.permissions.revoke | POST | /permissions/revoke | UNKNOWN | static_only |
| egress.permissions.reset | POST | /permissions/reset | UNKNOWN | static_only |
| egress.permissions.network_rules | PATCH | /permissions/network-rules | UNKNOWN | static_only |
| egress.permissions.connector | PATCH | /permissions/connectors/{connector} | connector | static_only |
| egress.permissions.connector.reset | DELETE | /permissions/connectors/{connector} | connector | static_only |

## email

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| email.mailbox.get | GET | /api/email/mailbox | UNKNOWN | static_only |
| email.mailbox.setup | GET | /api/email/mailbox/setup | UNKNOWN | static_only |
| email.mailbox.create | POST | /api/email/mailbox | UNKNOWN | static_only |
| email.mailbox.update | PATCH | /api/email/mailbox | name | static_only |
| email.mailbox.address_availability | GET | /api/email/mailbox/address-availability | handle | static_only |
| email.mailbox.setup.end | POST | /api/email/mailbox/setup/end | UNKNOWN | static_only |
| email.mailbox.delete | DELETE | /api/email/mailbox | UNKNOWN | static_only |
| email.messages.get | GET | /api/email/messages/{message_id} | message_id | static_only |
| email.messages.delete | DELETE | /api/email/messages/{message_id} | message_id | static_only |
| email.attachment.get | GET | /api/email/messages/{message_id}/attachments/{index} | message_id, index | static_only |
| email.threads.list | GET | /api/email/threads | cursor | static_only |
| email.threads.get | GET | /api/email/threads/{thread_id} | thread_id | static_only |
| email.owners.list | GET | /api/email/owners | limit, cursor | static_only |
| email.owners.revoke | DELETE | /api/email/owners/{owner_id} | owner_id | static_only |
| email.owner_challenges.create | POST | /api/email/owners/challenges | email_address | static_only |
| email.owner_challenges.verify | POST | /api/email/owners/challenges/{challenge_id}/verify | challenge_id, code | static_only |
| email.settings.get | GET | /api/email/settings | UNKNOWN | observed_error_only 403 |
| email.settings.update | PATCH | /api/email/settings | include_signature | static_only |
| email.owner_candidates.list | GET | /api/email/owner-candidates | UNKNOWN | static_only |

## feed

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| feed.list | GET | /api/feed | timezone | observed_success 200 |
| feed.infinite | GET | /api/feed/infinite | prompt_id, direct | static_only |
| feed.status | GET | /api/feed/status | prompt_id | observed_success 200 |
| feed.search | GET | /api/feed/search | UNKNOWN | static_only |
| feed.unit | GET | /api/feed/units/{unit_id} | unit_id | observed_success 200 |
| feed.unit.delete | DELETE | /api/feed/units/{unit_id} | unit_id | static_only |
| feed.unit.reaction | POST | /api/feed/units/{unit_id}/reaction | unit_id, reaction | static_only |
| feed.unit.tap | POST | /api/feed/units/{unit_id}/tap | unit_id, kind | static_only |
| feed.units.seen | POST | /api/feed/units/seen | views | observed_success 200 |
| feed.reorder | POST | /api/feed/reorder | UNKNOWN | static_only |
| feed.regenerate | POST | /api/feed/regenerate | UNKNOWN | static_only |
| feed.prompt.get | GET | /api/feed/prompt | UNKNOWN | observed_success 200 |
| feed.prompt.update | PATCH | /api/feed/prompt | prompt | static_only |
| feed.prompts.delete | DELETE | /api/feed/prompts/{prompt_id} | prompt_id | static_only |
| feed.social_source_icon | GET | /api/feed/social-source-icon/{source} | source | static_only |
| feed.unit.media | GET | /api/feed/units/{unit_id}/media/{handle} | unit_id, handle, v | observed_success 200 |

## foa

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| foa.accounts | GET | /api/foa/accounts | app | observed_success 200 |

## foa_auth

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| foa_auth.callback | POST | /api/foa_auth/callback | provider, account_ids, session_id | static_only |

## fs

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| fs.stats | POST | /fs/stats | UNKNOWN | static_only |
| fs.list | POST | /fs/list | path | observed_success 200 |
| fs.stat | POST | /fs/stat | path, route | observed_success 200 |
| fs.read | POST | /fs/read | path, offset, len | observed_success 200 |
| fs.reads | POST | /fs/reads | entries | observed_success 200 |
| fs.write | POST | /fs/write | path, data_base64, overwrite, append, create_parent | static_only |
| fs.delete | POST | /fs/delete | path, recursive | static_only |
| fs.rename | POST | /fs/rename | UNKNOWN | static_only |
| fs.mkdir | POST | /fs/mkdir | UNKNOWN | static_only |
| fs.library | POST | /fs/library | preset, limit, offset | observed_success 200 |
| fs.export | POST | /fs/export | path, format | static_only |
| fs.raw | GET | /fs/raw/{*path} | path | observed_success_and_error 200/206/404 |
| fs.thumbnail | GET | /fs/thumbnail/{*path} | path, p | observed_success 200 |
| fs.search | POST | /fs/search | path, limit, offset | observed_error_only 400 |
| fs.subscribe | POST | /api/fs/subscribe | paths | observed_success 200 |

## git

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| git.log | POST | /git/log | UNKNOWN | static_only |
| git.show_file | POST | /git/show_file | UNKNOWN | static_only |

## github

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| github.installation.callback | POST | /api/github/installation/callback | UNKNOWN | static_only |

## goal_prompt

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| goal_prompt | POST | /goal_prompt | prompt | static_only |

## goals

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| goals.list | GET | /goals | source | observed_success 200 |
| goals.get | GET | /goals/{id} | id | observed_success 200 |
| goals.update | PATCH | /goals/{id} | id | static_only |
| goals.reorder | PATCH | /goals/{id}/order | id, order | static_only |
| goals.delete | DELETE | /goals/{id} | id | static_only |
| goals.suggestions.decide | POST | /goals/{goal_id}/suggestions/{suggestion_id}/decision | goal_id, suggestion_id, decision | static_only |

## home_link_bug_reports

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| home_link_bug_reports.collect | POST | /api/debug/home-link-bug-reports | UNKNOWN | static_only |

## hotels

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| hotels.results | GET | /api/hotels/results | search_ref | static_only |
| hotels.details | GET | /api/hotels/details | search_ref, result_ref | static_only |
| hotels.events | POST | /api/hotels/events | UNKNOWN | static_only |

## idea-cards

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| idea-cards.media | GET | /api/idea-cards/media/{handle} | handle, v | observed_success 200 |

## identity

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| identity | GET | /identity | UNKNOWN | observed_success 200 |
| identity.subscribe | POST | /identity/subscribe | UNKNOWN | observed_success 200 |

## iframe

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| iframe.call | POST | /call | action, payload | static_only |

## invite

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| invite.badge.get | GET | /api/invite/badge | UNKNOWN | observed_success 200 |
| invite.badge.seen | POST | /api/invite/badge/seen | badge_version | static_only |

## link_preview

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| link_preview | POST | /api/link-preview | url, profile | static_only |

## memory

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| memory.search | POST | /memory/search | query, top_k, limit | static_only |
| memory.get | POST | /memory/get | memory_uri, uri | static_only |
| memory.consolidate | POST | /memory/consolidate | UNKNOWN | static_only |
| memory.reindex | POST | /memory/reindex | UNKNOWN | static_only |

## messenger

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| messenger.fb-check | GET | /api/messenger/fb-check | UNKNOWN | static_only |
| messenger.pin_status | GET | /api/messenger_companion/pin-status | session_id | static_only |

## messenger-read

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| messenger-read.unlock | POST | /api/messenger-read/unlock | UNKNOWN | static_only |

## messenger_companion

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| messenger_companion.unlock | POST | /api/messenger_companion/unlock | UNKNOWN | static_only |

## model

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| model.get | GET | /model | UNKNOWN | observed_success 200 |
| model.set | POST | /model | model | static_only |

## navigation

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| navigation.subscribe | POST | /navigation/subscribe | capabilities | observed_success 200 |
| navigation.recents.touch | POST | /navigation/recents/touch | source, item_key, event_type | observed_success 200 |
| navigation.pinned.set | POST | /navigation/pinned/set | source, item_key, pinned_order | static_only |
| navigation.tab_order.get | GET | /api/navigation/tab-order | UNKNOWN | observed_success 200 |
| navigation.tab_order.set | PUT | /api/navigation/tab-order | UNKNOWN | static_only |

## node

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| node.list | POST | /api/nodes/list | UNKNOWN | observed_success 200 |
| node.register | POST | /api/nodes/register | node_id, display_name, platform, commands_v2 | observed_success 200 |
| node.heartbeat | POST | /api/nodes/heartbeat | UNKNOWN | static_only |
| node.unpair | POST | /api/nodes/unpair | node_id | static_only |
| node.rename | POST | /api/nodes/rename | node_id, name | static_only |
| node.disconnect | POST | /api/nodes/disconnect | UNKNOWN | static_only |

## nodes

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| nodes.invoke_result | POST | /nodes/invoke-result | UNKNOWN | static_only |
| nodes.invoke_ack | POST | /nodes/invoke-ack | UNKNOWN | static_only |
| nodes.sync | POST | /nodes/sync | UNKNOWN | static_only |

## oauth

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| oauth.callback | POST | /oauth/callback | UNKNOWN | static_only |

## onboarding

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| onboarding.variants | GET | /api/onboarding/variants | UNKNOWN | static_only |
| onboarding.pages.start | POST | /onboarding/pages | UNKNOWN | static_only |
| onboarding.complete | POST | /onboarding/complete | UNKNOWN | static_only |
| onboarding.reset | POST | /onboarding/reset | UNKNOWN | static_only |
| onboarding.tasks | GET | /onboarding/tasks | UNKNOWN | static_only |
| onboarding.identity | GET | /onboarding/identity | UNKNOWN | static_only |
| onboarding.identity.set | POST | /onboarding/identity | UNKNOWN | static_only |
| onboarding.state | GET | /onboarding | UNKNOWN | static_only |
| onboarding.questions | GET | /onboarding/questions | UNKNOWN | static_only |

## peerSpaces

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| peerSpaces.share | POST | /peer-spaces/share | UNKNOWN | static_only |
| peerSpaces.unshare | POST | /peer-spaces/unshare | UNKNOWN | static_only |
| peerSpaces.shares.list | GET | /peer-spaces/shares/{slug} | slug | static_only |
| peerSpaces.sharedWithMe.list | GET | /peer-spaces/shared-with-me | UNKNOWN | static_only |
| peerSpaces.invited.get | GET | /peer-spaces/invited/{host_muse}/{space_id} | host_muse, space_id | static_only |
| peerSpaces.accessRequest | POST | /peer-spaces/by-id/{host_muse}/{space_id}/_access_request | host_muse, space_id, permission | static_only |
| peerSpaces.collaborators.get | GET | /peer-spaces/collaborators/{slug} | slug | static_only |
| peerSpaces.collaborators.set | PUT | /peer-spaces/collaborators/{slug} | slug, collaborators, expected_connection_revision | static_only |
| peerSpaces.members | GET | /peer-spaces/by-id/{host_muse}/{space_id}/_members | host_muse, space_id | static_only |
| peerSpaces.document | GET | /peer-spaces/{host_muse}/{slug}/ | host_muse, slug | static_only |
| peerSpaces.asset | GET | /peer-spaces/{host_muse}/{slug}/{*subpath} | host_muse, slug, subpath | static_only |
| peerSpaces.get | GET | /peer-spaces/by-id/{host_muse}/{space_id}/{*subpath} | host_muse, space_id, subpath | static_only |
| peerSpaces.export_html | GET | /peer-spaces/by-id/{host_muse}/{space_id}/export.html | host_muse, space_id | static_only |
| peerSpaces.post | POST | /peer-spaces/by-id/{host_muse}/{space_id}/{*subpath} | host_muse, space_id, subpath | static_only |

## peers

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| peers.status | GET | /peers/status | UNKNOWN | observed_success 200 |
| peers.list | GET | /peers | UNKNOWN | static_only |
| peers.invites.list | GET | /peers/invites | UNKNOWN | static_only |
| peers.disconnect | DELETE | /peers/{muse_id}?relationship_generation_id={relationship_generation_id}&relationship_revision={relationship_revision}&relationship_started_at_ms={relationship_started_at_ms}&request_expires_at_ms={request_expires_at_ms} | muse_id, relationship_generation_id, relationship_revision, relationship_started_at_ms, request_expires_at_ms | static_only |
| peers.update | PATCH | /peers/{muse_id} | muse_id | static_only |
| peers.reset_conversation | POST | /peers/{muse_id}/reset_conversation | muse_id, chat_session_id | static_only |
| peers.requests.list | GET | /peers/requests | direction | static_only |
| peers.invites.create | POST | /peers/invites | UNKNOWN | static_only |
| peers.suggestions | GET | /peers/suggestions | purpose | static_only |
| peers.suggestions.search | POST | /peers/suggestions/search | query, purpose | static_only |
| peers.invites.link | GET | /peers/invites/{invite_id}/link | invite_id | static_only |
| peers.invites.accept | POST | /peers/invites/accept | UNKNOWN | static_only |
| peers.invites.open | POST | /peers/invites/open | UNKNOWN | static_only |
| peers.invites.opened | GET | /peers/invites/opened | UNKNOWN | static_only |
| peers.inbox.deliver | POST | /peers/inbox/deliver | delivery_id, invite_b64, sender_display_name, expires_at | static_only |
| peers.inbox.list | GET | /peers/inbox | UNKNOWN | static_only |
| peers.inbox.decline | POST | /peers/inbox/decline | delivery_id | static_only |
| peers.inbox.acceptById | POST | /peers/inbox/{delivery_id}/accept | delivery_id | static_only |
| peers.invites.delivery | POST | /peers/invites/{invite_id}/delivery | invite_id | static_only |
| peers.activity.list | GET | /peers/activity | limit, actionable | static_only |
| peers.activity.dismiss | POST | /peers/activity/{activity_id}/dismiss | activity_id | static_only |
| peers.rules.list | GET | /peers/{muse_id}/rules | muse_id | static_only |
| peers.connections.get | GET | /peers/connections/{connection_id} | connection_id | static_only |
| peers.connections.list | GET | /peers/connections | limit, include, after | static_only |
| peers.connections.related | GET | /peers/connections/{connection_id}/related | connection_id, limit, after | static_only |
| peers.connections.resources | GET | /peers/connections/{connection_id}/resources | connection_id, kind, limit, after | static_only |
| peers.connections.disconnect | POST | /peers/connections/{connection_id}/disconnect | connection_id | static_only |
| peers.shared.target | GET | /peers/shared/{share_id}/target | share_id | static_only |
| peers.connections.connect | POST | /peers/connections/{connection_id}/connect | connection_id | static_only |
| peers.rules.delete | DELETE | /peers/{muse_id}/rules/{rule_id} | muse_id, rule_id | static_only |
| peers.invites.revoke | DELETE | /peers/invites/{invite_id} | invite_id | static_only |
| peers.requests.sas | GET | /peers/requests/{relationship_generation_id}/sas | relationship_generation_id | static_only |
| peers.requests.sas.confirm | POST | /peers/requests/{relationship_generation_id}/sas/confirm | relationship_generation_id | static_only |
| peers.requests.confirm | POST | /peers/requests/{relationship_generation_id}/confirm | relationship_generation_id | static_only |
| peers.discretion.write | POST | /fs/write | path, text, overwrite, append, create_parent | static_only |
| peers.photo | GET | /peers/{muse_id}/photo/{sha256} | muse_id, sha256 | static_only |
| peers.groupPicture | GET | /peers/{connection_id}/photo/{sha256} | connection_id, sha256 | static_only |
| peers.avatar | GET | /peers/{muse_id}/avatar/{sha256} | muse_id, sha256 | static_only |

## permissions

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| permissions.settings | GET | /permissions/settings | UNKNOWN | observed_success 200 |
| permissions.inventory | GET | /permissions/inventory | UNKNOWN | observed_success 200 |
| permissions.settings.update | PATCH | /permissions/settings | UNKNOWN | static_only |

## phone_call

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| phone_call.watch | POST | /api/phone-call/{phone_call_id}/subscribe | phone_call_id | static_only |
| phone_call.stop | POST | /api/phone-call/{phone_call_id}/stop | phone_call_id | static_only |

## pin

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| pin.update | POST | /api/pin-reminder/update | update_id, replaces_update_id, encrypted_pin_verifier, last_successful_entry_at_ms | static_only |
| pin.reminder_confirm | POST | /api/pin-reminder/confirm | reminder_id, update_id, state_revision, had_wrong_guess, last_successful_entry_at_ms | static_only |

## podcasts

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| podcasts.episodes.list | GET | /api/podcasts/episodes | UNKNOWN | observed_success 200 |
| podcasts.feed.get | GET | /api/podcasts/feed | UNKNOWN | observed_success 200 |
| podcasts.feeds.list | GET | /api/podcasts/feeds | UNKNOWN | observed_success 200 |
| podcasts.episode.delete | DELETE | /api/podcasts/episodes/{slug} | slug | static_only |

## product_improvements

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| product_improvements.get | GET | /api/product-improvements | UNKNOWN | observed_success 200 |
| product_improvements.set | POST | /api/product-improvements | training_enabled | static_only |

## professional_consent

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| professional_consent.resume | POST | /api/professional-consent/resume | correlation_id, presentation_id, idempotency_key | static_only |

## reactions

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| reactions.toggle | POST | /reactions/toggle | message_id, emoji | static_only |

## redteam

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| redteam.mocks.apply | POST | /redteam/mocks | UNKNOWN | static_only |
| redteam.mocks.clear | DELETE | /redteam/mocks | UNKNOWN | static_only |
| redteam.mocks.get | GET | /redteam/mocks | UNKNOWN | static_only |
| redteam.sidecar.tail | GET | /redteam/mocks/sidecar | limit | static_only |

## rv_migration

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| rv_migration.enable_export | POST | /yolk/v1/rv-migration/enable-export | UNKNOWN | static_only |

## saved

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| saved.default_status | GET | /api/saved/default | UNKNOWN | static_only |
| saved.default_save | POST | /api/saved/default | UNKNOWN | static_only |
| saved.item_delete | DELETE | /api/saved/items/{item_id} | item_id | static_only |

## search

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| search.debug_overrides.get | GET | /api/search/debug-overrides | UNKNOWN | static_only |
| search.debug_overrides.set | PATCH | /api/search/debug-overrides | UNKNOWN | static_only |

## session

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| session.start | POST | /session/start | method, session_id, params | prior_helper_error_only |
| session.archive | POST | /session/archive | method, session_id | static_only |
| session.unarchive | POST | /session/unarchive | method, session_id | static_only |
| session.pin | POST | /session/pin | UNKNOWN | static_only |
| session.unpin | POST | /session/unpin | method, session_id | static_only |
| session.rename | POST | /session/rename | session_id, title | prior_helper_success |
| session.delete | POST | /session/delete | method, session_id | static_only |

## sessions

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| sessions.list | GET | /api/session/list | include_peer_sidechats, view | observed_success 200 |
| sessions.get | GET | /api/session/list/{id} | id | observed_success 200 |

## shared_agents

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| shared_agents.list | GET | /shared-agents | UNKNOWN | static_only |
| shared_agents.capabilities | GET | /shared-agents/capabilities | UNKNOWN | observed_error_only 404 |
| shared_agents.detail | GET | /shared-agents/{shared_agent_id} | shared_agent_id | static_only |
| shared_agents.delete | DELETE | /shared-agents/{shared_agent_id} | shared_agent_id | static_only |
| shared_agents.state.update | PATCH | /shared-agents/{shared_agent_id}/state | shared_agent_id, state | static_only |
| shared_agents.identity.update | PATCH | /shared-agents/{shared_agent_id}/identity | shared_agent_id, display_name, description, presentation | static_only |
| shared_agents.definition | GET | /shared-agents/{shared_agent_id}/definition | shared_agent_id | static_only |
| shared_agents.create | POST | /shared-agents/create-idempotent | create_request_id, display_name, description, instructions, presentation, scope_manifest_version, scope_items, capability_descriptors | static_only |
| shared_agents.definition.update | PATCH | /shared-agents/{shared_agent_id}/definition | shared_agent_id, instructions, scope_manifest_version, scope_items, capability_descriptors | static_only |
| shared_agents.shares.list | GET | /shared-agents/{shared_agent_id}/shares | shared_agent_id | static_only |
| shared_agents.shares.create | POST | /shared-agents/{shared_agent_id}/shares | shared_agent_id, invitation_request_id, invitation_secret_hash | static_only |
| shared_agents.shares.conversation | GET | /shared-agents/{shared_agent_id}/shares/{share_id}/conversation | shared_agent_id, share_id | static_only |
| shared_agents.shares.revoke | POST | /shared-agents/{shared_agent_id}/shares/{share_id}/revoke | shared_agent_id, share_id | static_only |
| shared_agents.remote.open | POST | /api/shared-agents/remote/open | UNKNOWN | static_only |
| shared_agents.remote.send | POST | /api/shared-agents/remote/send | client_message_id, message | static_only |

## shared_space

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| shared_space.callback | POST | /share/callback | UNKNOWN | static_only |

## sharing

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| sharing.eligibility | GET | /api/sharing/eligibility | content_type, content_id | static_only |
| sharing.attempt | POST | /api/sharing/attempt | content_type, content_id, share_operation_id | static_only |

## shopping

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| shopping.merchant_details | GET | /api/shopping | type, connector, merchant_id, offset | static_only |
| shopping.product_details | GET | /api/shopping | type, connector, product_id, insert_developer_message, currency, version, include_configuration | observed_success 200 |
| shopping.cart | GET | /api/shopping/cart | widget_id | static_only |
| shopping.events | POST | /api/shopping/events | UNKNOWN | static_only |

## skills

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| skills.list | GET | /skills | UNKNOWN | observed_error_only 404 |
| skills.disconnect | POST | /skills/disconnect | UNKNOWN | static_only |
| skills.set_disabled | POST | /skills/set-disabled | UNKNOWN | static_only |

## spaces

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| spaces.list | GET | /spaces/v2 | include_constructing | observed_success 200 |
| spaces.side_chat.get | GET | /api/spaces/{space_id}/side-chat | space_id | static_only |
| spaces.side_chat.set | PUT | /api/spaces/{space_id}/side-chat | space_id, side_chat_id | static_only |
| spaces.rename | POST | /spaces/rename | slug, name | static_only |
| spaces.delete | DELETE | /spaces/v2/{slug} | slug | static_only |
| spaces.owned.delete | DELETE | /spaces/v2/{slug}?source=space | slug | static_only |
| spaces.saved.delete | DELETE | /spaces/v2/{slug}?source=saved_space | slug | static_only |
| spaces.save | POST | /spaces/v2/{slug}/save | slug | static_only |
| spaces.share.review | GET | /spaces/share/{slug}/review | slug | static_only |
| spaces.share | POST | /spaces/share/{slug} | slug, share_type, require_disclosure_confirmation, disclosure_confirmation | static_only |
| spaces.share.settings | GET | /spaces/share/{slug}/settings | slug | static_only |
| spaces.sharing.settings | GET | /spaces/share/{slug}/settings | slug, accepts_confirmation | static_only |
| spaces.audience.get | GET | /spaces/share/{slug}/audience | slug, refresh | static_only |
| spaces.audience.set | POST | /spaces/share/{slug}/audience/update | slug | static_only |
| spaces.share.settings.save | POST | /spaces/share/{slug}/settings | slug | static_only |
| spaces.share.status | GET | /spaces/share/{slug} | slug | static_only |
| spaces.unshare | DELETE | /spaces/share/{slug} | slug | static_only |
| spaces.share.fix | POST | /spaces/share/{slug}/fix | slug, message | static_only |
| spaces.share.template.publish | POST | /api/spaces/share/{slug}/template | slug | static_only |
| spaces.share.template.dialog | POST | /api/spaces/share/{slug}/template?accepts_confirmation=true | slug | static_only |
| spaces.debug.summary | GET | /spaces/{slug}/debug/summary | slug | static_only |
| spaces.debug.invocations | GET | /spaces/{slug}/debug/invocations | slug, limit | static_only |
| spaces.debug.invocation | GET | /spaces/{slug}/debug/invocations/{invocation_id} | slug, invocation_id | static_only |
| spaces.debug.log | GET | /spaces/{slug}/debug/log | slug | static_only |
| spaces.export_html | GET | /spaces/{slug}/export.html | slug | static_only |
| spaces.cvm.render | GET | /spaces/cvm/{slug}/ | slug | static_only |
| spaces.cvm.get | GET | /spaces/cvm/{slug}/{*subpath} | slug, subpath | static_only |
| spaces.cvm.post | POST | /spaces/cvm/{slug}/{*subpath} | slug, subpath | static_only |
| spaces.glyph | GET | /api/spaces/icons/{asset} | asset | static_only |
| spaces.subscribe | POST | /spaces/subscribe | UNKNOWN | observed_success 200 |

## ssh

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| ssh.operator.enable | POST | /v1/ssh/operator/enable | UNKNOWN | static_only |
| ssh.operator.disable | POST | /v1/ssh/operator/disable | UNKNOWN | static_only |

## subagents

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| subagents.list | GET | /subagents | UNKNOWN | observed_success 200 |
| subagents.status | GET | /subagents/status | agent_id | observed_success_and_error 200/400 |

## subscription

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| subscription.callback | POST | /subscription/callback | result | static_only |
| subscription.redeem_complimentary | POST | /subscription/redeem-complimentary | UNKNOWN | static_only |

## tasks

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| tasks.list | GET | /tasks | UNKNOWN | observed_success 200 |
| tasks.runs | GET | /tasks/runs | limit, job_id | observed_success 200 |
| tasks.run | POST | /tasks/{job_id}/run | job_id | static_only |
| tasks.pause | POST | /api/tasks/{job_id}/pause | job_id | static_only |
| tasks.resume | POST | /api/tasks/{job_id}/resume | job_id | static_only |
| tasks.delete | DELETE | /api/tasks/{job_id} | job_id | static_only |
| tasks.subscribe | POST | /tasks/subscribe | UNKNOWN | static_only |

## theme

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| theme.subscribe | POST | /themes/subscribe | UNKNOWN | observed_success 200 |

## travelers

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| travelers.list | GET | /api/travelers | UNKNOWN | static_only |
| travelers.form | GET | /api/travelers/form | schema_versions, traveler_id, request_id | static_only |
| travelers.save | POST | /api/travelers/save | schema_version, traveler_id, request_id, idempotency_key, values | static_only |
| travelers.delete | POST | /api/travelers/delete | traveler_id | static_only |

## username_password_auth

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| username_password_auth.callback | POST | /username_password_auth/callback | UNKNOWN | static_only |

## vault

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| vault.luks_status | GET | /luks/status | UNKNOWN | static_only |

## vm

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| vm.health | GET | /health | UNKNOWN | observed_success 200 |
| vm.enrollment_health | GET | /health/enrollment | UNKNOWN | static_only |

## vm_migrations

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| vm_migrations.latest | GET | /api/vm-migrations/latest | UNKNOWN | static_only |

## voice

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| voice.user_speech_started | POST | /api/voice/user-speech-started | UNKNOWN | static_only |
| voice.calls.user_speech | POST | /api/voice/calls/user-speech | call_id, state | static_only |
| voice.active_voice | GET | /api/voice/active-voice | UNKNOWN | observed_success 200 |
| voice.active_voice.save | POST | /api/voice/active-voice | voice_id, source, saved_voice_id, profile_id | static_only |
| voice.calls.media_endpoint | GET | /api/voice/calls/media-endpoint | enable_media_to_cosmos | observed_success 200 |
| voice.available_voices | GET | /api/voice/available-voices | UNKNOWN | observed_success 200 |
| voice.catalog | GET | /api/voice/catalog | limit, offset, pin_selected | observed_success 200 |
| voice.catalog_filters | GET | /api/voice/catalog/filters | UNKNOWN | observed_success 200 |
| voice.speak | POST | /api/voice/speak | voice_id, text, format, stream | observed_error_only 404 |
| voice.custom_voices.list | GET | /api/voice/custom-voices | UNKNOWN | observed_success 200 |
| voice.custom_voices.rename | PATCH | /api/voice/custom-voices/{saved_voice_id} | saved_voice_id | static_only |
| voice.custom_voices.delete | DELETE | /api/voice/custom-voices/{saved_voice_id} | saved_voice_id | static_only |
| voice.pipeline_profiles | GET | /api/voice/pipeline-profiles | UNKNOWN | static_only |
| voice.select_pipeline_profile | POST | /api/voice/pipeline-profile | profile_id | static_only |
| voice.s2s_prompts | GET | /api/voice/s2s-prompts | UNKNOWN | static_only |
| voice.select_s2s_prompt | POST | /api/voice/s2s-prompt | prompt_id | static_only |
| voice.companion_models | GET | /api/voice/companion-models | UNKNOWN | observed_error_only 403 |
| voice.select_companion_model | POST | /api/voice/companion-model | model_id | static_only |
| voice.avatar_video.prepare | POST | /api/voice/avatar-video/prepare | UNKNOWN | static_only |
| voice.start_call | POST | /api/voice/start-call | UNKNOWN | static_only |
| voice.end_call | POST | /api/voice/end-call | UNKNOWN | static_only |
| voice.onboarding.reset | POST | /api/voice/onboarding/reset | UNKNOWN | static_only |
| voice.announcement | GET | /api/voice/announcement | UNKNOWN | static_only |
| voice.dictation | POST | /api/voice/dictation?sample_rate_hz={sample_rate_hz} | sample_rate_hz | static_only |
| voice.calls.join | POST | /voice/calls/join | UNKNOWN | static_only |

## wallet

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| wallet.get | GET | /wallet | approval_id | static_only |
| wallet.set | POST | /wallet | approval_id, payment_method, payment_type, payment_id | static_only |
| wallet.checkout_info | GET | /wallet/checkout-info | payment_method | static_only |

## whatsapp

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| whatsapp.login | POST | /whatsapp/login | UNKNOWN | static_only |
| whatsapp.install | POST | /whatsapp/install | UNKNOWN | static_only |

## whatsapp_companion

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| whatsapp_companion.link | POST | /whatsapp_companion/link | phone_number, session_id | static_only |
| whatsapp_companion.status | GET | /whatsapp_companion/status | session_id | static_only |

## widgets

| RPC 方法 | HTTP | 逻辑路径 | 参数线索（非完整 schema） | 证据/状态 |
|---|---|---|---|---|
| widgets.credential_capture_completed | POST | /widgets/credential-capture-completed | approval_id, credential_id | static_only |
| widgets.state.set | POST | /widgets/state | base_version, mutation_id, state, widget_id | observed_success 200 |
| widgets.state.patch | POST | /widgets/state/patch | UNKNOWN | static_only |

## 直接 HTTP、Next Action 与 query 候选

直接 fetch 共 260 处，URL 表达式归并后 69 项（表达式归并不是服务端同一路径证明）。原 body/headers 表达式、源码 offset、wrapper 候选标签见 static/http-fetch-calls.json。

| HTTP | URL/表达式模板 | 类型 | 调用点 |
|---|---|---|---:|
| POST | /api/hatch/viewer-profile | literal_or_lexically_resolved | 17 |
| GET | /api/hatch/artifact-share?id=${EXPR}${EXPR} | template_expression | 10 |
| POST | /api/hatch/dismiss-promotion | literal_or_lexically_resolved | 4 |
| POST | /api/hatch/stateful-sharing | literal_or_lexically_resolved | 27 |
| GET | /api/hatch/cloudflare-shared-space-frame-url?shortcode=${EXPR}${EXPR} | template_expression | 24 |
| POST | /api/hatch/media-share | wrapped_path_argument_candidate | 11 |
| POST | /api/hatch/media-share/lookup | wrapped_path_argument_candidate | 11 |
| GET | /api/og-metadata?${EXPR} | template_expression | 13 |
| GET | /api/hatch/peer-invites/${EXPR} | template_expression | 14 |
| POST | /api/hatch/idea-share-preview | literal_or_lexically_resolved | 5 |
| GET | /api/hatch/sharing-recipients | wrapped_path_argument_candidate | 13 |
| POST | /api/bug-report | literal_or_lexically_resolved | 6 |
| POST | /api/hatch/account-email | literal_or_lexically_resolved | 1 |
| POST | /api/ptt/encryption-key | literal_or_lexically_resolved | 3 |
| POST | /api/checkout/init | literal_or_lexically_resolved | 3 |
| GET | /api/session?vm_state=live | wrapped_path_argument_candidate | 6 |
| DELETE | /api/hatch/saved-spaces | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/trusted-network/contacts | literal_or_lexically_resolved | 1 |
| UNKNOWN | /api/hatch/invite | literal_or_lexically_resolved | 2 |
| GET | /api/hatch/trusted-network/contacts?purpose=${EXPR} | template_expression | 1 |
| POST | /api/consent/record | literal_or_lexically_resolved | 1 |
| GET | /api/session | literal_or_lexically_resolved | 5 |
| POST | /api/hatch/voice/tts/stream | literal_or_lexically_resolved | 3 |
| POST | /api/hatch/voice/tts | literal_or_lexically_resolved | 3 |
| GET | /api/hatch/cvm-replace-state?${EXPR} | template_expression | 5 |
| POST | /api/hatch/cvm-chip-selection | literal_or_lexically_resolved | 5 |
| GET | /api/hatch/cvm-chip-allowlist?${EXPR})} | template_expression | 5 |
| GET | /api/hatch/feature-invites/mine | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/invite-code/redeem | literal_or_lexically_resolved | 2 |
| POST | /api/hatch/reset-vm | wrapped_path_argument_candidate | 5 |
| POST | /api/hatch/home-link/address-suggestions | wrapped_path_argument_candidate | 1 |
| POST | /api/hatch/home-link/address-validation | wrapped_path_argument_candidate | 1 |
| POST | /api/hatch/accept-channel-tos | literal_or_lexically_resolved | 1 |
| GET | /api/hatch/channel-tos-disclosure?${EXPR})} | template_expression | 1 |
| GET | /api/hatch/place-details?${EXPR} | template_expression | 4 |
| GET | /api/hatch/media-share/preview?${EXPR} | template_expression | 1 |
| POST | /api/checkout/order-purchase-status | literal_or_lexically_resolved | 1 |
| POST | /api/support/help-ticket | literal_or_lexically_resolved | 6 |
| GET | /api/hatch/voice/avatar-idle-video?${EXPR} | template_expression | 1 |
| UNKNOWN | /api/hatch/cvm-waitlist | wrapped_path_argument_candidate | 1 |
| GET | /api/checkout/stripe/publishable-key | literal_or_lexically_resolved | 3 |
| POST | /api/hatch/token | literal_or_lexically_resolved | 1 |
| POST | /api/auth/check | literal_or_lexically_resolved | 1 |
| POST | /api/checkout/credential | literal_or_lexically_resolved | 1 |
| POST | /api/checkout/finalize | literal_or_lexically_resolved | 1 |
| POST | /api/checkout/update-payment | literal_or_lexically_resolved | 1 |
| POST | /api/checkout/paypal/init-link | literal_or_lexically_resolved | 1 |
| POST | /api/checkout/paypal/complete-link | literal_or_lexically_resolved | 1 |
| POST | /api/wallet/cards | literal_or_lexically_resolved | 1 |
| GET | /api/hatch/plan-offer | wrapped_path_argument_candidate | 2 |
| POST | /api/checkout/card-processing-info | literal_or_lexically_resolved | 1 |
| GET | /api/hatch/ccv-status | literal_or_lexically_resolved | 1 |
| POST | /api/checkout/save-and-finalize | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/promotion-status?key=${EXPR} | template_expression | 3 |
| POST | /api/hatch/ssh-access/tokens | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/replace-vm | wrapped_path_argument_candidate | 1 |
| POST | /api/cookies/upgrade | literal_or_lexically_resolved | 1 |
| DELETE | /api/hatch/dismiss-promotion | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/shared-agents/ticket | literal_or_lexically_resolved | 1 |
| GET | /api/hatch/app-download/mac | literal_or_lexically_resolved | 1 |
| POST | /api/auth/caa-events | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/lease-vm | wrapped_path_argument_candidate | 1 |
| POST | /api/auth/save-account | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/noise-notary-token | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/redteam-feedback/files | literal_or_lexically_resolved | 1 |
| GET | /api/consent/status | literal_or_lexically_resolved | 1 |
| GET | /api/client-ip | literal_or_lexically_resolved | 1 |
| POST | /api/auth/checkpoint/terminate | literal_or_lexically_resolved | 1 |
| POST | /api/hatch/vm/wake | literal_or_lexically_resolved | 1 |

Next Action 共 27 个代码 ID；5 个 action 解析到 27 处调用。未触发写 Action，未导出 RSC opaque arguments。ID 随部署变化，不是鉴权 token，也不能当固定 REST URL。

| 导出名提示 | Action ID | 静态调用点数 |
|---|---|---:|
| markHatchInviteCodeRevealed | 40122a5a7ff465a059e1c629897b7f9e398bbc8ebf | 1 |
| readHatchInviteCodeRevealed | 409fde3f0a348abae089b7c5d6b5393d7eed20f359 | 1 |
| executePlanChangeAction | 705eaf87030e27b6e99bc82fc141dcb715dbde8ee2 | 6 |
| enableHatchVmAction | 4094c9949eb8a9b8aaf3187b6b776f9cd3d6ea3dfb | 0 |
| updateHatchViewerNameAction | 40e729a28c4c28981f8a3d2e98018ac2cca1187e3e | 0 |
| submitSurveyNextAction | 605444a4a9111a621ceb9ee19200fc910ff85937f4 | 0 |
| dismissSurveyAction | 0037693d7f04af88a6f1f2531d82a9802b4d787a47 | 0 |
| previewDowngradeAction | 6026a2e46d833079712a5bb1b4f489cb643be666eb | 0 |
| reactivateSubscriptionAction | 00047a02a5316e98bf2b17bafedf92fc22ea0ff884 | 0 |
| cancelSubscriptionAction | 008d032138212d71f12dda9034216ceba0654ce1b3 | 0 |
| revokeAndRefundSubscriptionAction | 001f5103296bacb9f440e83d2814c34196cf863ae4 | 0 |
| mintPaymentPortalAction | 40d0f5eb9613c7905663a977ca021a81c532a8177d | 0 |
| fetchHomeLinkAddressesAction | 001121026d109a7d2ace7dbd2993ea0a05c73120f6 | 0 |
| placeHomeLinkOrderAction | 406fb006737be848eef3be82b267ff80bf86cbfb5d | 0 |
| revokeHatchDeviceTokensAction | 407ba527fea7be6ff0b0e98ce4ca35732fdb5cc552 | 0 |
| invalidateOnboardingCache | 00988abe4aa46e09484b7ac0ea472d762766d985a1 | 0 |
| previewPlanChangeAction | 600a4d18b20d14e8b90efa111cce0726b607d5c9f0 | 0 |
| fetchSubscriptionAction | 406cd44441421b58cea8309747129141947de9f499 | 13 |
| fetchSubscriptionPlansAction | 40aba6a4157e01f2103cdf4f735a1f4885c74ad417 | 0 |
| updateHatchOnboardingViewerNameAction | 40b786caccf9facf6d363df731f483640147d9a5d1 | 0 |
| fetchHatchNameRequirementAction | 0061c7a870859b8207c70fc393f22071498b82871e | 0 |
| resetHatchActivationAction | 00e71256d0e4fdf762e68aa8701087ae1248451ee3 | 0 |
| redeemComplimentarySubscriptionAction | 406ea0af3d9bd9b9c98c797309c4a64dea1f098593 | 0 |
| claimPlanOfferAction | 407632e20615925160036ab0cdff4be182978353c5 | 0 |
| fetchAccountsCenterEntrypointAction | 40402f14adc13b21a3ba939cfa3ca3cbaa55192980 | 0 |
| startSurveyAction | 00e96d47d8c0d0f789112b463c8c488c17b8620f71 | 0 |
| updateUserPreferencesAction | 40518ddfdf9b262afd43b4bcfc047a530bf6081ee7 | 6 |

312 个 query/mutate 语法候选不是 312 个 tRPC 接口。实际 HTTP 观察到 links.getLinkShimInfo、legal.getMuseTermsUrl；命名候选与反例保留在 catalog/query-and-trpc-candidates.json。不能从函数变量名还原出的过程标为未知。

## 真请求与响应

runtime/read-only-probes.json 保存 28 次探测（25 成功/3 失败），runtime/application.raw.json 保存 1891 条过滤后的应用层记录。runtime/observed-methods.json 是本轮全部 81 个方法名的状态与字段类型表，敏感值没有输出。catalog/rpc-endpoints.json 的 runtime_sample_refs 指向原数组索引；先定位，再 JSON.parse(data.body)。response_fields 是观察到的字段并集，数组元素不是正式 schema。

## 覆盖限制

公开 chunk 字面依赖遍历在 1,485 个脚本达到本次闭包；不代表所有部署资源/后端路由闭包。服务端独有、动态加载字符串计算、其他账号/地区/订阅/灰度功能未穷尽。未做购买、删除、归档、设置更改、授权、拨号、空间发布等验证；静态发现的高影响接口仅列目录。公开源码中的开发/调试入口也不代表当前账号可用。


另有 [4,455 个连接器工具动作标识](catalog/connector-tool-action-identifiers.json)，从权限元数据的原 action key 提取。它们是能力目录，不是 4,455 条 HTTP 接口，也未逐个调用。包内不捆绑 1,485 个完整脚本；提供索引、URL、SHA 与必要片段。离线验证不等于重新验证未来线上版本。
