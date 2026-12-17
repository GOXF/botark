import type { ComponentType } from 'react'
import { V46RoomMemberRebindMock } from './mocks/v46-room-member-rebind'
import { V47RoomMemberFilesMock } from './mocks/v47-room-member-files'
import { V48WorkspaceSourcesMock } from './mocks/v48-workspace-sources'
import { V17TrayMock } from './mocks/v17-tray'
import { V19StatusDotMock } from './mocks/v19-status-dot'
import { V20ProxySubMock } from './mocks/v20-proxy-sub'
import { V21BoardDragMock } from './mocks/v21-board-drag'
import { V20ProxySubRealMock } from './mocks/v20-proxy-sub-real'
import { V21BoardDragRealMock } from './mocks/v21-board-drag-real'
import { V22RoomAdminMock } from './mocks/v22-room-admin'
import { V22GroupDragMock } from './mocks/v22-group-drag'
import { V23RoomCapMock } from './mocks/v23-room-cap'
import { V24RoomLiveMock } from './mocks/v24-room-live'
import { V25RoomTeamMock } from './mocks/v25-room-team'
import { V26MuseCardsMock } from './mocks/v26-muse-cards'
import { V29ProxyAssignOpenMock, V29ProxyAssignPageMock, V29ProxyRemoveConfirmMock } from './mocks/v29-proxy-assign'
import { V28ProxyPoolEmptyMock, V28ProxyPoolStepsMock } from './mocks/v28-proxy-pool-steps'
import { V30RoomRoutedMock } from './mocks/v30-room-routed'
import { V31ProjectRowMock } from './mocks/v31-project-row'
import { V33ExternalConfirmMock, V33ExternalFormsMock } from './mocks/v33-external-agents'
import { V33bExternalRealMock } from './mocks/v33b-external-real'
import { V34RoomUncertainMock } from './mocks/v34-room-uncertain'
import { V34bRoomUncertainRealMock } from './mocks/v34b-room-uncertain-real'
import { V32RoomContextMock } from './mocks/v32-room-context'
import { V32bRoomContextLiveMock } from './mocks/v32b-room-context-live'
import { V32RoomWorkflowMock } from './mocks/v32-room-workflow'
import { V32RoomWorkflowRealMock } from './mocks/v32-room-workflow-real'
import { V34ReskinAfterMock, V34ReskinBeforeMock } from './mocks/v34-reskin-room'
import { V36ReskinMeasuredMock } from './mocks/v36-reskin-measured'
import { V37UiKitMock } from './mocks/v37-ui-kit'
import { V37AppRoomMock, V37AppSettingsMock } from './mocks/v37-app'
import { V38FileCardsMock } from './mocks/v38-file-cards'
import { V38bFileCardsRealMock } from './mocks/v38b-file-cards-real'
import { V39RoomCourtesyMock } from './mocks/v39-room-courtesy'
import { P94D1SessionsMock, P94D3OptionsMock, P94D4CardsMock } from './mocks/p94-phone-sessions-widgets'
import { P94RDesktopMock } from './mocks/p94r-desktop-real'
import { P96D1SettingsMock, P96D2OffMock, P96D3ChatMock } from './mocks/p96-mcp-control'
import { P96RChatMock, P96ROffMock, P96RSettingsMock, P96RSwitchMock } from './mocks/p96r-mcp-real'
import { M122DispatchOffMock, M122DispatchOnMock, M122HubMock } from './mocks/m122-mcp-now'
import { M122wCustomMock, M122wModeMock, M122wNgrokOkMock, M122wPublishHeaderMock, M122wPublishMock } from './mocks/m122w-public-address'
import { M122wRealMock } from './mocks/m122w-real'
import { V40RoomHandoffAllowMock } from './mocks/v40-room-handoff-allow'
import { V41RoomCollabChainMock } from './mocks/v41-room-collab-chain'
import { V42RoomHourlyCapMock } from './mocks/v42-room-hourly-cap'
import { V43HarkCardFormMock } from './mocks/v43-hark-card-form'
import { V44RoomUsageBudgetMock } from './mocks/v44-room-usage-budget'
import { V45RoomDispatchNamingMock } from './mocks/v45-room-dispatch-naming'
import { V39CanvasBriefPickerMock } from './mocks/v39-canvas-brief-picker'
import { V35ThinkingLoaderMock, V35TokenNotifyMock } from './mocks/v35-free-parts'

/** Mock name (the ?mock= value and PNG file name) → component. */
export const MOCKS: Record<string, ComponentType> = {
  'v40-room-handoff-allow': V40RoomHandoffAllowMock,
  'v41-room-collab-chain': V41RoomCollabChainMock,
  'v42-room-hourly-cap': V42RoomHourlyCapMock,
  'v43-hark-card-form': V43HarkCardFormMock,
  'v44-room-usage-budget': V44RoomUsageBudgetMock,
  'v45-room-dispatch-naming': V45RoomDispatchNamingMock,
  'v39-room-courtesy': V39RoomCourtesyMock,
  'v31-project-row': V31ProjectRowMock,
  'v17-tray': V17TrayMock,
  'v19-status-dot': V19StatusDotMock,
  'v20-proxy-sub': V20ProxySubMock,
  'v21-board-drag': V21BoardDragMock,
  'v20-proxy-sub-real': V20ProxySubRealMock,
  'v21-board-drag-real': V21BoardDragRealMock,
  'v22-room-admin': V22RoomAdminMock,
  'v22-group-drag': V22GroupDragMock,
  'v23-room-cap': V23RoomCapMock,
  'v24-room-live': V24RoomLiveMock,
  'v25-room-team': V25RoomTeamMock,
  'v26-muse-cards': V26MuseCardsMock,
  'v28-proxy-pool-steps': V28ProxyPoolStepsMock,
  'v28-proxy-pool-empty': V28ProxyPoolEmptyMock,
  'v29-proxy-assign-page': V29ProxyAssignPageMock,
  'v29-proxy-assign-open': V29ProxyAssignOpenMock,
  'v29-proxy-remove-confirm': V29ProxyRemoveConfirmMock,
  'v30-room-routed': V30RoomRoutedMock,
  'v33-external-forms': V33ExternalFormsMock,
  'v33-external-confirm': V33ExternalConfirmMock,
  'v33b-external-real': V33bExternalRealMock,
  'v34-room-uncertain': V34RoomUncertainMock,
  'v34b-room-uncertain-real': V34bRoomUncertainRealMock,
  'v32-room-context': V32RoomContextMock,
  'v32b-room-context-live': V32bRoomContextLiveMock,
  'v32-room-workflow': V32RoomWorkflowMock,
  'v32-room-workflow-real': V32RoomWorkflowRealMock,
  'v34-reskin-before': V34ReskinBeforeMock,
  'v34-reskin-after': V34ReskinAfterMock,
  'v35-thinking-loader': V35ThinkingLoaderMock,
  'v35-token-notify': V35TokenNotifyMock,
  'v36-reskin-measured': V36ReskinMeasuredMock,
  'v37-ui-kit': V37UiKitMock,
  'v37-app-room': V37AppRoomMock,
  'v37-app-settings': V37AppSettingsMock,
  'v38-file-cards': V38FileCardsMock,
  'v38b-file-cards-real': V38bFileCardsRealMock,
  'p94-d1-sessions': P94D1SessionsMock,
  'p94-d3-options': P94D3OptionsMock,
  'p94-d4-cards': P94D4CardsMock,
  'p94r-d-desktop': P94RDesktopMock,
  'p96-d1-settings': P96D1SettingsMock,
  'p96-d2-off': P96D2OffMock,
  'p96-d3-chat': P96D3ChatMock,
  'p96r-d-settings': P96RSettingsMock,
  'p96r-d-off': P96ROffMock,
  'p96r-d-chat': P96RChatMock,
  'p96r-d-switch': P96RSwitchMock,
  'v39-canvas-brief-picker': V39CanvasBriefPickerMock,
  'v46-room-member-rebind': V46RoomMemberRebindMock,
  'v47-room-member-files': V47RoomMemberFilesMock,
  'v48-workspace-sources': V48WorkspaceSourcesMock,
  'm122-hub': M122HubMock,
  'm122-dispatch-off': M122DispatchOffMock,
  'm122-dispatch-on': M122DispatchOnMock,
  'm122w-mode': M122wModeMock,
  'm122w-ngrok-ok': M122wNgrokOkMock,
  'm122w-custom': M122wCustomMock,
  'm122w-publish': M122wPublishMock,
  'm122w-publish-header': M122wPublishHeaderMock,
  'm122w-real': M122wRealMock
}
