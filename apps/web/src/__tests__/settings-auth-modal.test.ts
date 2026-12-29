import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  shouldAutoOpenLoginBrowser,
  shouldTriggerDesktopNotification,
  shouldTriggerInAppRunToast,
  usePhasorStore
} from '../store';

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

  it('suppresses duplicate auto-open when CLI already opened the browser or session already opened once', () => {
    const opened = new Set<string>();
    expect(
      shouldAutoOpenLoginBrowser(
        {
          id: 'sess-omp',
          authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?x=1',
          browserOpenedByCli: true
        },
        opened
      )
    ).toBe(false);

    expect(
      shouldAutoOpenLoginBrowser(
        {
          id: 'sess-cb',
          authUrl: 'https://www.codebuddy.cn/login?state=1',
          browserOpenedByCli: false
        },
        opened
      )
    ).toBe(true);

    opened.add('sess-cb');
    expect(
      shouldAutoOpenLoginBrowser(
        {
          id: 'sess-cb',
          authUrl: 'https://www.codebuddy.cn/login?state=1',
          browserOpenedByCli: false
        },
        opened
      )
    ).toBe(false);
  });

  it('suppresses noisy OS notifications while focused, suppresses per-member group toasts, and enforces cooldown', () => {
    // Focused foreground window never pops routine OS bottom-right notifications
    expect(
      shouldTriggerDesktopNotification({
        kind: 'milestone',
        isWindowFocused: true,
        nowMs: 50_000,
        lastDesktopNotifAtMs: 0
      })
    ).toBe(false);

    // Unfocused window allows notification once cooldown elapsed, then throttles bursts
    expect(
      shouldTriggerDesktopNotification({
        kind: 'milestone',
        isWindowFocused: false,
        nowMs: 50_000,
        lastDesktopNotifAtMs: 0
      })
    ).toBe(true);
    expect(
      shouldTriggerDesktopNotification({
        kind: 'milestone',
        isWindowFocused: false,
        nowMs: 55_000,
        lastDesktopNotifAtMs: 50_000
      })
    ).toBe(false);

    // Individual group-chat member completions never spam toasts; active focused task skips routine completion toast
    expect(
      shouldTriggerInAppRunToast({
        run: { taskId: 't1', status: 'completed', groupMemberId: 'mbr-1' },
        selectedTaskId: 't2',
        isWindowFocused: true
      })
    ).toBe(false);
    expect(
      shouldTriggerInAppRunToast({
        run: { taskId: 't1', status: 'completed', groupMemberId: null },
        selectedTaskId: 't1',
        isWindowFocused: true
      })
    ).toBe(false);
    expect(
      shouldTriggerInAppRunToast({
        run: { taskId: 't1', status: 'completed', groupMemberId: null },
        selectedTaskId: 't2',
        isWindowFocused: true
      })
    ).toBe(true);
    expect(
      shouldTriggerInAppRunToast({
        run: { taskId: 't1', status: 'failed', groupMemberId: 'mbr-1' },
        selectedTaskId: 't1',
        isWindowFocused: true
      })
    ).toBe(true);
  });
});
