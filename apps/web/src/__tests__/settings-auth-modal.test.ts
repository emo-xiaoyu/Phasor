import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePhasorStore } from '../store';

describe('Settings & AgentAuthModal state lifecycle', () => {
  beforeEach(() => {
    usePhasorStore.setState({
      showSettingsModal: false,
      settingsTab: 'bot',
      authModalState: null,
      activeLoginSession: null
    });
  });

  it('opens and closes AgentAuthModal independently of SettingsModal without leaving stale state', () => {
    const store = usePhasorStore.getState();

    // Clicking re-login from Chat opens auth modal directly even when Settings is closed
    store.openAuthModal({
      agentId: 'opencode',
      profileId: 'prof-1',
      createNewSlot: false,
      initialMode: 'oauth',
      initialOAuthProvider: 'Google AI Ultra plan'
    });

    let state = usePhasorStore.getState();
    expect(state.showSettingsModal).toBe(false);
    expect(state.authModalState).toEqual({
      open: true,
      agentId: 'opencode',
      profileId: 'prof-1',
      createNewSlot: false,
      initialMode: 'oauth',
      initialOAuthProvider: 'Google AI Ultra plan'
    });

    // Closing auth modal clears authModalState so opening Settings later never pops it back up
    state.closeAuthModal();
    usePhasorStore.getState().openSettings('accounts');
    state = usePhasorStore.getState();
    expect(state.showSettingsModal).toBe(true);
    expect(state.settingsTab).toBe('accounts');
    expect(state.authModalState).toBeNull();
  });

  it('clearStaleLoginSession clears failed/completed sessions but preserves active login sessions', () => {
    usePhasorStore.setState({
      activeLoginSession: {
        id: 'login-failed',
        agentId: 'pi',
        status: 'failed',
        loginMode: 'browser_oauth',
        profileId: null,
        createNewSlot: false,
        setAsDefault: true,
        oauthProvider: 'google-ai-ultra',
        oauthMethod: null,
        authUrl: null,
        deviceCode: null,
        needsCodeInput: false,
        detectedEmail: null,
        detectedPlan: null,
        errorMessage: 'pi exited with code 1',
        logs: [],
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString()
      }
    });

    usePhasorStore.getState().clearStaleLoginSession();
    expect(usePhasorStore.getState().activeLoginSession).toBeNull();

    usePhasorStore.setState({
      activeLoginSession: {
        id: 'login-live',
        agentId: 'pi',
        status: 'waiting_browser',
        loginMode: 'browser_oauth',
        profileId: null,
        createNewSlot: false,
        setAsDefault: true,
        oauthProvider: 'google-ai-ultra',
        oauthMethod: null,
        authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test',
        deviceCode: null,
        needsCodeInput: false,
        detectedEmail: null,
        detectedPlan: null,
        errorMessage: null,
        logs: [],
        startedAt: new Date().toISOString(),
        endedAt: null
      }
    });

    usePhasorStore.getState().clearStaleLoginSession();
    expect(usePhasorStore.getState().activeLoginSession?.id).toBe('login-live');
  });

  it('refreshes agents on completed login WS event for any agent (including Pi and OpenCode)', () => {
    const refreshSpy = vi.fn(async () => {});
    usePhasorStore.setState({ refreshAgents: refreshSpy });

    usePhasorStore.getState().applyWsEvent({
      event: 'agent.login.updated',
      payload: {
        id: 'login-pi-ok',
        agentId: 'pi',
        status: 'completed',
        loginMode: 'browser_oauth',
        profileId: null,
        createNewSlot: false,
        setAsDefault: true,
        oauthProvider: 'google-ai-ultra',
        oauthMethod: null,
        authUrl: null,
        deviceCode: null,
        needsCodeInput: false,
        detectedEmail: 'Google AI Ultra plan',
        detectedPlan: 'Google AI Ultra plan',
        errorMessage: null,
        logs: [],
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString()
      }
    });

    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });
});
