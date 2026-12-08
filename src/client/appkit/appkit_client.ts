import type { AccessToken, AgentOSEvent, AppBundle, AppOpenToolRegistration, AppOpenToolRegistrationResult } from '../../types';
import { ApiClient, parseSse } from '../../utils';

export class AppKitClient {
  constructor(private readonly apiClient: ApiClient = new ApiClient()) {}

  registerBundle(bundle: AppBundle): Promise<AccessToken> {
    return this.apiClient.request<AccessToken>('/appkit/register', {
      method: 'POST',
      data: bundle
    });
  }

  /** Register with the bearer used to open the live AppKit subscription. */
  async registerOpenTool(
    bearerToken: string, registration: AppOpenToolRegistration
  ): Promise<AppOpenToolRegistrationResult> {
    const path = '/appkit/opentool/register';
    const gateway = new URL(this.apiClient.buildUrl(path));
    if (!['http:', 'https:'].includes(gateway.protocol) ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(gateway.hostname)) {
      throw new Error('App OpenTool registration requires a loopback gateway');
    }
    return this.apiClient.request(path, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearerToken}` },
      data: registration,
      redirect: 'error'
    });
  }

  async subscribe(
    bearerToken: string,
    signal?: AbortSignal,
    toolEvents?: { scope: 'all' } | { scope: 'selected'; toolIds: string[] }
  ): Promise<AsyncGenerator<AgentOSEvent>> {
    const response = await this.apiClient.requestStream('/appkit/subscribe', {
      query: toolEvents
        ? {
            toolEvents: toolEvents.scope,
            ...(toolEvents.scope === 'selected'
              ? { toolIds: toolEvents.toolIds.join(',') }
              : {})
          }
        : undefined,
      headers: {
        authorization: `Bearer ${bearerToken}`
      },
      signal
    });
    return (async function* (): AsyncGenerator<AgentOSEvent> {
      for await (const event of parseSse(response)) {
        yield {
          agentosEventType: event.event,
          data: event.data
        };
      }
    })();
  }
}
