import type { ToolModule } from "../tool.ts";
import { listNumbersTool } from "./list-numbers.ts";
import { purchaseNumberTool } from "./purchase-number.ts";
import { setNumberPropertiesTool } from "./set-number-properties.ts";
import { sendMessageTool } from "./send-message.ts";
import { replyToMessageTool } from "./reply-to-message.ts";
import { updateMessageTool } from "./update-message.ts";
import { startTypingTool } from "./start-typing.ts";
import { stopTypingTool } from "./stop-typing.ts";
import { listMessagesTool } from "./list-messages.ts";
import { listGroupsTool } from "./list-groups.ts";
import { listGroupParticipantsTool } from "./list-group-participants.ts";
import { createGroupTool } from "./create-group.ts";
import { addGroupParticipantsTool } from "./add-group-participants.ts";
import { promoteGroupParticipantsTool } from "./promote-group-participants.ts";
import { demoteGroupParticipantsTool } from "./demote-group-participants.ts";
import { removeGroupParticipantsTool } from "./remove-group-participants.ts";
import { listContactsTool } from "./list-contacts.ts";
import { lookupNumberTool } from "./lookup-number.ts";
import { requestLocationTool } from "./request-location.ts";
import { getLocationTool } from "./get-location.ts";
import { listLocationsTool } from "./list-locations.ts";
import { placeCallTool } from "./place-call.ts";
import { listCallsTool } from "./list-calls.ts";
import { getCallTool } from "./get-call.ts";
import { stopCallTool } from "./stop-call.ts";
import { getAccountStatusTool } from "./get-account-status.ts";
import { authLoginTool } from "./auth-login.ts";
import { authVerifyOtpTool } from "./auth-verify-otp.ts";
import { authRegisterNumberTool } from "./auth-register-number.ts";
import { waitForEventTool } from "./wait-for-event.ts";
import { addUrlTargetTool } from "./add-url-target.ts";
import { addCommandTargetTool } from "./add-command-target.ts";
import { removeLocalTargetTool } from "./remove-local-target.ts";
import { listLocalTargetsTool } from "./list-local-targets.ts";
import { listenInstallTool } from "./listen-install.ts";
import { listenUninstallTool } from "./listen-uninstall.ts";
import { listenStatusTool } from "./listen-status.ts";
import {
  addPolicyEntriesTool,
  createPolicyTool,
  deletePolicyTool,
  getPolicyTool,
  listPoliciesTool,
  removePolicyEntriesTool,
  updatePolicyTool,
} from "./policies.ts";
import {
  createWebhookTool,
  deleteWebhookTool,
  getWebhookSecretTool,
  getWebhookTool,
  listWebhooksTool,
  pingWebhookTool,
  updateWebhookTool,
} from "./webhooks.ts";

/** Every tool registered on the local stdio MCP server. */
export const tools: ToolModule[] = [
  listNumbersTool,
  purchaseNumberTool,
  setNumberPropertiesTool,
  sendMessageTool,
  updateMessageTool,
  replyToMessageTool,
  startTypingTool,
  stopTypingTool,
  listMessagesTool,
  listGroupsTool,
  listGroupParticipantsTool,
  createGroupTool,
  addGroupParticipantsTool,
  promoteGroupParticipantsTool,
  demoteGroupParticipantsTool,
  removeGroupParticipantsTool,
  listContactsTool,
  lookupNumberTool,
  requestLocationTool,
  getLocationTool,
  listLocationsTool,
  placeCallTool,
  listCallsTool,
  getCallTool,
  stopCallTool,
  getAccountStatusTool,
  authLoginTool,
  authRegisterNumberTool,
  authVerifyOtpTool,
  waitForEventTool,
  listPoliciesTool,
  getPolicyTool,
  createPolicyTool,
  updatePolicyTool,
  deletePolicyTool,
  addPolicyEntriesTool,
  removePolicyEntriesTool,
  listWebhooksTool,
  getWebhookTool,
  createWebhookTool,
  updateWebhookTool,
  deleteWebhookTool,
  pingWebhookTool,
  getWebhookSecretTool,
  addUrlTargetTool,
  addCommandTargetTool,
  removeLocalTargetTool,
  listLocalTargetsTool,
  listenInstallTool,
  listenUninstallTool,
  listenStatusTool,
];
