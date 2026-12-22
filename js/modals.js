// Modals, overlays, floating rest timer bar, and toast notifications.

(function (Gainz) {
  const { ROMAN, STORAGE_KEY, ACTIVE_KEY, BUILT_IN_PLAN, EMPTY_STORE, el, ICONS, emptyExercise, emptyDay, formatDuration, state, updateStore, render, unlockAudio, syncRestLoop, addRest, saveBuilder, signInWithGoogle, signOutUser, deleteCloudStore } = Gainz;

  function googleLogoSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.style.flexShrink = '0';
    [
      { d: 'M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z', fill: '#4285F4' },
      { d: 'M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z', fill: '#34A853' },
      { d: 'M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z', fill: '#FBBC05' },
      { d: 'M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z', fill: '#EA4335' },
    ].forEach((p) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', p.d);
      path.setAttribute('fill', p.fill);
      svg.appendChild(path);
    });
    return svg;
  }

  function renderBuilderModal(rootEl) {
    if (state.builder) {
      const b = state.builder;
      const dayTabs = b.days.map((d, di) => el('button', {
        type: 'button',
        className: `day-pill-btn${b.dayIdx === di ? ' pink-grad' : ' neu-btn'}`,
        style: b.dayIdx === di ? '' : 'color:#9ca3af',
        textContent: `Day ${ROMAN[di] || di + 1}`,
        onClick: () => { b.dayIdx = di; render(); },
      }));
      dayTabs.push(el('button', {
        type: 'button',
        className: 'day-pill-btn neu-btn',
        style: 'color:#ff2e93',
        textContent: '+ Day',
        onClick: () => { b.days.push(emptyDay(b.days.length + 1)); b.dayIdx = b.days.length - 1; render(); },
      }));
    
      const bodyChildren = [];
      if (b.error) bodyChildren.push(el('div', { className: 'neu-inset', style: 'padding:0.75rem;border-radius:0.75rem;color:#f87171;font-size:0.75rem;font-weight:700', textContent: b.error }));
      bodyChildren.push(el('input', {
        type: 'text',
        className: 'field-input neu-inset',
        placeholder: 'Plan name (e.g. Upper / Lower)',
        value: b.name,
        onInput: (e) => { b.name = e.target.value; b.error = ''; },
      }));
      bodyChildren.push(el('input', {
        type: 'text',
        className: 'field-input neu-inset',
        placeholder: 'Tagline (optional, e.g. Hypertrophy · Gym)',
        value: b.tagline || '',
        onInput: (e) => { b.tagline = e.target.value; },
      }));
      bodyChildren.push(el('div', { className: 'day-tabs-scroll' }, dayTabs));
    
      const curDay = b.days[b.dayIdx];
      if (curDay) {
        const titleRow = [el('input', {
          type: 'text',
          className: 'field-input neu-inset',
          style: 'flex:1',
          value: curDay.title,
          onInput: (e) => { curDay.title = e.target.value; },
        })];
        if (b.days.length > 1) {
          titleRow.push(el('button', {
            type: 'button',
            className: 'icon-btn-sq neu-btn',
            style: 'width:2.75rem;height:2.75rem;color:#f87171',
            onClick: () => { b.days.splice(b.dayIdx, 1); b.dayIdx = Math.max(0, b.dayIdx - 1); render(); },
          }, [ICONS.trash()]));
        }
    
        const dayCardChildren = [el('div', { className: 'btn-row' }, titleRow)];
        curDay.exercises.forEach((ex, ei) => {
          const exTop = [el('input', {
            type: 'text',
            className: 'field-input neu-card',
            style: 'flex:1;padding:0.5rem 0.75rem;border-radius:0.5rem',
            placeholder: `Exercise ${ei + 1}`,
            value: ex.name,
            onInput: (e) => { ex.name = e.target.value; },
          })];
          if (curDay.exercises.length > 1) {
            exTop.push(el('button', {
              type: 'button',
              className: 'icon-btn-sq neu-btn',
              style: 'color:#f87171',
              'aria-label': 'Remove exercise',
              onClick: () => { curDay.exercises.splice(ei, 1); render(); },
            }, [ICONS.trash()]));
          }
    
          const mins = Math.floor((parseInt(ex.defaultTimerSec, 10) || 0) / 60);
          const secs = (parseInt(ex.defaultTimerSec, 10) || 0) % 60;
    
          dayCardChildren.push(el('div', { className: 'neu-inset stack-xs', style: 'padding:0.75rem;border-radius:0.75rem' }, [
            el('div', { className: 'btn-row' }, exTop),
            el('div', { className: 'stats-grid-3', style: 'gap:0.5rem' }, [
              el('div', {}, [
                el('label', { className: 'stepper-field-label', textContent: 'Sets' }),
                el('input', { type: 'number', inputMode: 'numeric', min: '1', max: '12', className: 'field-input neu-card', style: 'padding:0.5rem;border-radius:0.5rem;text-align:center;font-size:0.75rem', value: String(ex.sets), onInput: (e) => { ex.sets = e.target.value; } }),
              ]),
              el('div', {}, [
                el('label', { className: 'stepper-field-label', textContent: 'Reps' }),
                el('input', { type: 'text', className: 'field-input neu-card', style: 'padding:0.5rem;border-radius:0.5rem;text-align:center;font-size:0.75rem', value: ex.reps, onInput: (e) => { ex.reps = e.target.value; } }),
              ]),
              el('div', {}, [
                el('label', { className: 'stepper-field-label', style: 'color:rgba(165,180,252,0.8)', textContent: 'Rest (m:s)' }),
                el('div', { className: 'neu-card', style: 'display:flex;align-items:center;justify-content:center;gap:0.25rem;padding:0.5rem 0.375rem;border-radius:0.5rem' }, [
                  el('input', { type: 'number', inputMode: 'numeric', min: '0', max: '59', 'aria-label': 'Rest minutes', className: 'timer-edit-input', style: 'width:1.75rem;padding:0;font-size:0.75rem', value: String(mins), onInput: (e) => { ex.defaultTimerSec = Math.max(0, Math.min(59, parseInt(e.target.value, 10) || 0)) * 60 + secs; } }),
                  el('span', { style: 'font-size:0.6875rem;font-weight:700;color:#6b7280', textContent: ':' }),
                  el('input', { type: 'number', inputMode: 'numeric', min: '0', max: '59', 'aria-label': 'Rest seconds', className: 'timer-edit-input', style: 'width:1.75rem;padding:0;font-size:0.75rem', value: String(secs).padStart(2, '0'), onInput: (e) => { ex.defaultTimerSec = mins * 60 + Math.max(0, Math.min(59, parseInt(e.target.value, 10) || 0)); } }),
                ]),
              ]),
            ]),
          ]));
        });
    
        dayCardChildren.push(el('button', {
          type: 'button',
          className: 'complete-set-btn neu-btn',
          style: 'margin-top:0;color:#ff2e93;font-size:0.75rem;font-weight:800',
          onClick: () => { curDay.exercises.push(emptyExercise()); render(); },
        }, [ICONS.plus(), el('span', { textContent: 'Add Exercise' })]));
    
        bodyChildren.push(el('div', { className: 'neu-card insights-card stack-sm' }, dayCardChildren));
      }
    
      rootEl.appendChild(el('div', { className: 'modal-backdrop builder' }, [
        el('div', { className: 'builder-sheet' }, [
          el('div', { className: 'builder-head' }, [
            el('div', { style: 'min-width:0' }, [
              el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: b.fromAI ? 'Review AI Plan' : b.editingId ? 'Edit Plan' : 'New Workout Plan' }),
              b.fromAI ? el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: 'Tweak anything below, then add it to Workouts.' }) : null,
            ]),
            el('button', { type: 'button', className: 'icon-btn-sq neu-btn', onClick: () => { state.builder = null; render(); } }, [ICONS.close()]),
          ]),
          el('div', { className: 'builder-body stack-md' }, bodyChildren),
          el('div', { className: 'builder-foot' }, [
            el('button', { type: 'button', className: 'btn-secondary neu-btn', textContent: 'Cancel', onClick: () => { state.builder = null; render(); } }),
            el('button', { type: 'button', className: 'btn-primary pink-grad', textContent: b.fromAI ? 'Add to Workouts' : 'Save Plan', onClick: saveBuilder }),
          ]),
        ]),
      ]));
    }
  }

  function renderSettingsModal(rootEl, { weeklyGoal }) {
    if (state.showSettingsModal) {
      const goalBtns = [1, 2, 3, 4, 5, 6, 7].map((days) => el('button', {
        type: 'button',
        className: `goal-btn${weeklyGoal === days ? ' pink-grad' : ' neu-btn'}`,
        textContent: String(days),
        onClick: () => updateStore({ weeklyWorkoutGoal: days }),
      }));
    
      const modalChildren = [
        el('div', { className: 'top-bar-row' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Settings' }),
          el('button', { type: 'button', className: 'icon-btn-sq neu-btn', 'aria-label': 'Close settings', onClick: () => { state.showSettingsModal = false; render(); } }, [ICONS.close()]),
        ]),
      ];

      // Account & Cloud Sync (Google Sign-In + Firestore)
      if (state.authUser) {
        const u = state.authUser;
        const statusLabel = state.syncStatus === 'syncing'
          ? 'Syncing…'
          : state.syncStatus === 'offline'
            ? 'Offline'
            : state.syncStatus === 'error'
              ? 'Sync error'
              : 'Synced';
        const statusCls = state.syncStatus === 'synced'
          ? 'synced'
          : state.syncStatus === 'error'
            ? 'error'
            : state.syncStatus === 'offline'
              ? 'offline'
              : '';
        const avatarNode = u.photoURL
          ? el('img', { src: u.photoURL, alt: '', referrerpolicy: 'no-referrer', className: 'account-avatar' })
          : el('div', { className: 'account-avatar account-initial', textContent: (u.displayName || u.email || 'G').charAt(0).toUpperCase() });
        const accChildren = [
          el('div', { className: 'account-card neu-inset' }, [
            el('div', { className: 'account-info' }, [
              avatarNode,
              el('div', { style: 'min-width:0;flex:1' }, [
                el('div', { className: 'account-name', textContent: u.displayName || 'Gainz User' }),
                u.email ? el('div', { className: 'account-email', textContent: u.email }) : null,
              ]),
              el('span', { className: `sync-pill ${statusCls}`, textContent: statusLabel }),
            ]),
            state.syncError ? el('div', { className: 'sync-error-text', textContent: state.syncError }) : null,
            el('button', {
              type: 'button',
              className: 'complete-set-btn neu-btn',
              style: 'margin-top:0;min-height:2.5rem;font-size:0.8125rem;color:#d1d5db',
              textContent: 'Sign Out',
              onClick: () => signOutUser(),
            }),
          ]),
        ];
        modalChildren.push(el('div', { className: 'stack-xs' }, [
          el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'Account & Cloud Sync' }),
          ...accChildren,
        ]));
      } else {
        modalChildren.push(el('div', { className: 'stack-xs' }, [
          el('div', {}, [
            el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'Account & Cloud Sync' }),
            el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: 'Sign in with Google to back up and sync plans & history across devices.' }),
          ]),
          el('button', {
            type: 'button',
            className: 'google-btn neu-btn',
            disabled: state.authBusy,
            onClick: () => signInWithGoogle(),
          }, [googleLogoSvg(), el('span', { textContent: state.authBusy ? 'Signing in…' : 'Continue with Google' })]),
          state.syncError ? el('div', { className: 'sync-error-text', textContent: state.syncError }) : null,
        ]));
      }

      modalChildren.push(
        el('div', { className: 'settings-divider stack-sm' }, [
          el('div', {}, [
            el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'Weekly Workout Goal' }),
            el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: 'How many days per week do you want to train?' }),
          ]),
          el('div', { className: 'goal-grid' }, goalBtns),
          el('div', { style: 'text-align:center;font-size:0.75rem;font-weight:700;color:#ff2e93', textContent: `${weeklyGoal} ${weeklyGoal === 1 ? 'day' : 'days'} / week` }),
        ])
      );
    
      const aiCfg = state.store.aiConfig || { provider: 'gemini', apiKey: '' };
      const aiProvider = aiCfg.provider === 'openai' ? 'openai' : 'gemini';
      const keyInput = el('input', {
        type: state.showAiKey ? 'text' : 'password',
        className: 'field-input neu-inset',
        style: 'flex:1;padding:0.625rem 0.875rem;font-size:0.8125rem',
        autocomplete: 'off',
        placeholder: aiProvider === 'openai' ? 'sk-...' : 'AIza...',
        onInput: (e) => {
          state.store = {
            ...state.store,
            aiConfig: { ...aiCfg, provider: aiProvider, apiKey: e.target.value },
          };
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.store)); } catch {}
        },
      });
      keyInput.value = aiCfg.apiKey || '';
    
      const aiSectionChildren = [
        el('div', {}, [
          el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'AI Coach API Key' }),
          el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: 'Optional. Stored only on this device. Leave blank to use the Smart Offline Generator.' }),
        ]),
        el('div', { className: 'ai-seg neu-inset' }, [
          el('button', {
            type: 'button',
            className: `ai-seg-btn${aiProvider === 'gemini' ? ' active' : ''}`,
            style: 'min-height:2.25rem;font-size:0.75rem',
            textContent: 'Gemini',
            onClick: () => updateStore({ aiConfig: { ...aiCfg, provider: 'gemini' } }),
          }),
          el('button', {
            type: 'button',
            className: `ai-seg-btn${aiProvider === 'openai' ? ' active' : ''}`,
            style: 'min-height:2.25rem;font-size:0.75rem',
            textContent: 'OpenAI',
            onClick: () => updateStore({ aiConfig: { ...aiCfg, provider: 'openai' } }),
          }),
        ]),
        el('div', { className: 'key-row' }, [
          keyInput,
          el('button', {
            type: 'button',
            className: 'icon-btn-sq neu-btn',
            style: 'width:2.5rem;height:2.5rem',
            'aria-label': state.showAiKey ? 'Hide API key' : 'Show API key',
            onClick: () => { state.showAiKey = !state.showAiKey; render(); },
          }, [state.showAiKey ? ICONS.eyeOff() : ICONS.eye()]),
        ]),
      ];
      if ((aiCfg.apiKey || '').trim()) {
        aiSectionChildren.push(el('button', {
          type: 'button',
          className: 'ai-link-btn',
          style: 'align-self:flex-start;color:#f87171',
          textContent: 'Clear saved key',
          onClick: () => updateStore({ aiConfig: { ...aiCfg, apiKey: '' } }),
        }));
      }
      modalChildren.push(el('div', { className: 'settings-divider stack-xs' }, aiSectionChildren));
    
      if (state.installPrompt) {
        modalChildren.push(el('div', { style: 'padding-top:0.5rem;border-top:1px solid rgba(255,255,255,0.06)' }, [
          el('button', {
            type: 'button',
            className: 'complete-set-btn neu-btn',
            style: 'margin-top:0;min-height:3rem;color:#34d399',
            onClick: async () => {
              state.installPrompt.prompt();
              try { await state.installPrompt.userChoice; } catch {}
              state.installPrompt = null;
              render();
            },
          }, [ICONS.download(), el('span', { textContent: 'Install App' })]),
        ]));
      }
    
      modalChildren.push(el('div', { style: 'padding-top:0.5rem;border-top:1px solid rgba(255,255,255,0.06)' }, [
        el('button', {
          type: 'button',
          className: 'complete-set-btn neu-btn',
          style: 'margin-top:0;min-height:3rem;color:#f87171',
          onClick: () => { state.showSettingsModal = false; state.showClearModal = true; render(); },
        }, [ICONS.trash(), el('span', { textContent: 'Reset All Data' })]),
      ]));
    
      modalChildren.push(el('button', { type: 'button', className: 'btn-primary pink-grad', style: 'width:100%', textContent: 'Done', onClick: () => { state.showSettingsModal = false; render(); } }));
    
      rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [el('div', { className: 'neu-card modal-card stack-md' }, modalChildren)]));
    }
  }

  function renderConfirmModals(rootEl) {
    if (state.planToDelete) {
      const target = state.planToDelete;
      rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
        el('div', { className: 'neu-card modal-card stack-md' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Delete Plan?' }),
          el('p', { className: 'ex-reps', style: 'margin:0', textContent: `Remove ${target.name}? Your history stays intact.` }),
          el('div', { className: 'btn-row' }, [
            el('button', { type: 'button', className: 'btn-secondary neu-btn', style: 'flex:1', textContent: 'Cancel', onClick: () => { state.planToDelete = null; render(); } }),
            el('button', {
              type: 'button',
              className: 'btn-danger',
              textContent: 'Delete',
              onClick: () => {
                const next = state.store.customRoutines.filter((r) => r.id !== target.id);
                state.planToDelete = null;
                if (state.selectedRoutineId === target.id) {
                  state.selectedRoutineId = BUILT_IN_PLAN.id;
                  state.activeTab = 'day1';
                  state.mainTab = 'plans';
                  state.lastWorkoutView = 'plans';
                }
                updateStore({ customRoutines: next });
              },
            }),
          ]),
        ]),
      ]));
    }
    
    if (state.pendingStartDayId) {
      const targetDayId = state.pendingStartDayId;
      rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
        el('div', { className: 'neu-card modal-card stack-md' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Switch Workout?' }),
          el('p', { className: 'ex-reps', style: 'margin:0', textContent: 'Starting a new day discards your current active timer.' }),
          el('div', { className: 'btn-row' }, [
            el('button', { type: 'button', className: 'btn-secondary neu-btn', style: 'flex:1', textContent: 'Keep Current', onClick: () => { state.pendingStartDayId = null; render(); } }),
            el('button', { type: 'button', className: 'btn-primary pink-grad', textContent: 'Switch', onClick: () => startDay(targetDayId) }),
          ]),
        ]),
      ]));
    }
    
    if (state.showClearModal) {
      rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
        el('div', { className: 'neu-card modal-card stack-md' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Reset All Data?' }),
          el('p', { className: 'ex-reps', style: 'margin:0', textContent: 'This clears all logged workouts, weights, reps, and custom plans.' }),
          el('div', { className: 'btn-row' }, [
            el('button', { type: 'button', className: 'btn-secondary neu-btn', style: 'flex:1', textContent: 'Cancel', onClick: () => { state.showClearModal = false; render(); } }),
            el('button', {
              type: 'button',
              className: 'btn-danger',
              textContent: 'Reset',
              onClick: () => {
                try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(ACTIVE_KEY); } catch {}
                if (typeof deleteCloudStore === 'function') deleteCloudStore();
                state.store = { ...EMPTY_STORE, aiConfig: { ...EMPTY_STORE.aiConfig } };
                state.activeWorkout = null;
                state.selectedRoutineId = BUILT_IN_PLAN.id;
                state.activeTab = 'day1';
                state.mainTab = 'plans';
                state.lastWorkoutView = 'plans';
                state.selectedCalDay = null;
                state.showClearModal = false;
                render();
              },
            }),
          ]),
        ]),
      ]));
    }
  }

  function renderRestBar(rootEl) {
    if (state.rest.active) {
      const pct = state.rest.total > 0 ? Math.min(100, (state.restSec / state.rest.total) * 100) : 0;
      const fill = el('div', { id: 'rest-fill', className: `rest-progress-fill${state.rest.done ? ' done' : ''}` });
      fill.style.width = state.rest.done ? '100%' : `${pct}%`;
    
      rootEl.appendChild(el('div', { className: 'neu-card rest-bar' }, [
        el('div', { className: 'rest-progress-track' }, [fill]),
        el('div', { className: 'rest-inner' }, [
          el('div', { style: 'min-width:0' }, [
            el('div', { id: 'rest-label', className: 'rest-label', textContent: state.rest.done ? 'Rest Complete' : state.rest.name }),
            el('div', { id: 'rest-clock', className: `rest-clock font-mono tabular-nums${state.rest.done ? ' done' : ''}`, textContent: formatDuration(state.restSec) }),
          ]),
          el('div', { className: 'rest-actions' }, [
            el('button', { type: 'button', className: 'rest-plus-btn neu-btn', textContent: '+30s', onClick: () => addRest(30) }),
            el('button', {
              type: 'button',
              className: 'rest-toggle-btn',
              'aria-label': state.rest.running ? 'Pause timer' : 'Resume timer',
              onClick: () => {
                unlockAudio();
                const r = state.rest;
                if (r.running) {
                  r.running = false;
                  r.pausedMs = Math.max(0, r.end - Date.now());
                  r.end = null;
                  syncRestLoop();
                  render();
                } else {
                  const ms = r.pausedMs ?? state.restSec * 1000;
                  r.running = true;
                  r.end = Date.now() + ms;
                  r.pausedMs = null;
                  r.done = false;
                  syncRestLoop();
                  render();
                }
              },
            }, [state.rest.running ? ICONS.pause() : ICONS.play()]),
            el('button', {
              type: 'button',
              className: 'rest-close-btn neu-btn',
              'aria-label': 'Close timer',
              onClick: () => { state.rest.active = false; state.rest.running = false; syncRestLoop(); render(); },
            }, [ICONS.close()]),
          ]),
        ]),
      ]));
    }
  }

  function renderToast(rootEl) {
    if (state.toast) {
      rootEl.appendChild(el('div', { className: `toast-pill${state.rest.active ? ' above-rest' : ''}` }, [
        ICONS.checkCircle(),
        el('span', { textContent: state.toast }),
      ]));
    }
  }

  Object.assign(Gainz, { renderBuilderModal, renderSettingsModal, renderConfirmModals, renderRestBar, renderToast });
})(window.Gainz = window.Gainz || {});
