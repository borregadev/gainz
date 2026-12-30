// Modals, overlays, floating rest timer bar, and toast notifications.

(function (Gainz) {
  const { SVG_NS, ROMAN, STORAGE_KEY, ACTIVE_KEY, BUILT_IN_PLAN, EMPTY_STORE, EXERCISE_LIBRARY, el, ICONS, emptyExercise, emptyDay, toDateKey, formatDuration, formatUkDate, getWeightUnit, getExerciseHistory, classifyMuscleGroup, createExerciseIllustration, findExercisePhotoInfo, state, getSelectedDay, updateStore, showToast, render, unlockAudio, syncRestLoop, addRest, syncWakeLock, saveBuilder, deleteWorkoutLog, swapSessionExercise, signInWithGoogle, signOutUser, deleteCloudStore } = Gainz;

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
          const exTop = [
            createExerciseIllustration(ex.name, 'xs'),
            el('input', {
              type: 'text',
              className: 'field-input neu-card',
              style: 'flex:1;padding:0.5rem 0.75rem;border-radius:0.5rem',
              placeholder: `Exercise ${ei + 1}`,
              value: ex.name,
              onInput: (e) => { ex.name = e.target.value; },
            }),
          ];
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
    
      const aiCfg = state.store.aiConfig || { apiKey: '' };
      const keyInput = el('input', {
        type: state.showAiKey ? 'text' : 'password',
        className: 'field-input neu-inset',
        style: 'flex:1;padding:0.625rem 0.875rem;font-size:0.8125rem',
        autocomplete: 'off',
        placeholder: 'AIza...',
        onInput: (e) => {
          state.store = {
            ...state.store,
            aiConfig: { apiKey: e.target.value },
          };
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.store)); } catch {}
        },
      });
      keyInput.value = aiCfg.apiKey || '';
    
      const aiSectionChildren = [
        el('div', {}, [
          el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'Gemini API Key' }),
          el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: 'Stored only on this device. Powers Gemini Live Voice and text workout generation.' }),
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
          onClick: () => updateStore({ aiConfig: { apiKey: '' } }),
        }));
      }
      modalChildren.push(el('div', { className: 'settings-divider stack-xs' }, aiSectionChildren));

      // Preferences (device-local: unit, auto-advance, wake lock)
      const prefs = { ...EMPTY_STORE.prefs, ...(state.store.prefs || {}) };
      const unit = prefs.weightUnit === 'lb' ? 'lb' : 'kg';
      const setPref = (patch) => {
        const nextPrefs = { ...prefs, ...patch };
        updateStore({ prefs: nextPrefs });
        if ('wakeLock' in patch && typeof syncWakeLock === 'function') syncWakeLock();
      };
      modalChildren.push(el('div', { className: 'settings-divider stack-sm' }, [
        el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'Workout Preferences' }),
        el('div', { className: 'pref-row' }, [
          el('span', { className: 'pref-label', textContent: 'Weight Unit' }),
          el('div', { className: 'ai-seg neu-inset', style: 'width:7.5rem;padding:0.2rem;gap:0.2rem' }, [
            el('button', { type: 'button', className: `ai-seg-btn${unit === 'kg' ? ' active' : ''}`, style: 'min-height:2rem;font-size:0.75rem', textContent: 'kg', onClick: () => setPref({ weightUnit: 'kg' }) }),
            el('button', { type: 'button', className: `ai-seg-btn${unit === 'lb' ? ' active' : ''}`, style: 'min-height:2rem;font-size:0.75rem', textContent: 'lb', onClick: () => setPref({ weightUnit: 'lb' }) }),
          ]),
        ]),
        el('button', {
          type: 'button',
          className: 'pref-toggle-row neu-inset neu-btn',
          onClick: () => setPref({ autoAdvance: prefs.autoAdvance === false }),
        }, [
          el('span', { className: 'pref-label', textContent: 'Auto-advance after last set' }),
          el('span', { className: `toggle-pill${prefs.autoAdvance !== false ? ' on' : ''}`, textContent: prefs.autoAdvance !== false ? 'ON' : 'OFF' }),
        ]),
        el('button', {
          type: 'button',
          className: 'pref-toggle-row neu-inset neu-btn',
          onClick: () => setPref({ wakeLock: !prefs.wakeLock }),
        }, [
          el('span', { className: 'pref-label', textContent: 'Keep screen awake during workout' }),
          el('span', { className: `toggle-pill${prefs.wakeLock ? ' on' : ''}`, textContent: prefs.wakeLock ? 'ON' : 'OFF' }),
        ]),
      ]));

      // Backup & Restore (JSON Export / Import)
      modalChildren.push(el('div', { className: 'settings-divider stack-xs' }, [
        el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff', textContent: 'Backup & Restore' }),
        el('div', { className: 'btn-row' }, [
          el('button', {
            type: 'button',
            className: 'btn-secondary neu-btn',
            style: 'flex:1;min-height:2.75rem;display:inline-flex;align-items:center;justify-content:center;gap:0.4rem',
            onClick: () => {
              try {
                const { aiConfig, ...exportSafe } = state.store;
                const blob = new Blob([JSON.stringify({ app: 'gainz', exportedAt: new Date().toISOString(), data: exportSafe }, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `gainz-backup-${toDateKey()}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                showToast('Backup downloaded');
              } catch {
                showToast('Could not export backup');
              }
            },
          }, [ICONS.download(), el('span', { textContent: 'Export' })]),
          el('button', {
            type: 'button',
            className: 'btn-secondary neu-btn',
            style: 'flex:1;min-height:2.75rem',
            textContent: 'Import',
            onClick: () => {
              const inp = document.createElement('input');
              inp.type = 'file';
              inp.accept = 'application/json,.json';
              inp.addEventListener('change', (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  try {
                    const parsed = JSON.parse(String(reader.result || ''));
                    const d = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
                    if (!d || typeof d !== 'object') throw new Error('Invalid backup');
                    const curRoutines = state.store.customRoutines || [];
                    const rMap = new Map(curRoutines.map((r) => [r.id, r]));
                    (Array.isArray(d.customRoutines) ? d.customRoutines : []).forEach((r) => { if (r?.id && !rMap.has(r.id)) rMap.set(r.id, r); });
                    const mergedLogs = { ...(state.store.completedWorkoutLogs || {}) };
                    Object.entries(d.completedWorkoutLogs || {}).forEach(([dk, arr]) => {
                      if (!Array.isArray(arr)) return;
                      const seen = new Set((mergedLogs[dk] || []).map((l) => String(l.id)));
                      const next = [...(mergedLogs[dk] || [])];
                      arr.forEach((l) => { if (l?.id && !seen.has(String(l.id))) { seen.add(String(l.id)); next.push(l); } });
                      if (next.length) mergedLogs[dk] = next;
                    });
                    updateStore({
                      customRoutines: Array.from(rMap.values()).slice(0, 100),
                      completedWorkoutLogs: mergedLogs,
                      setWeights: { ...(state.store.setWeights || {}), ...(d.setWeights || {}) },
                      setReps: { ...(state.store.setReps || {}), ...(d.setReps || {}) },
                      userNotes: { ...(state.store.userNotes || {}), ...(d.userNotes || {}) },
                      customExerciseTimers: { ...(state.store.customExerciseTimers || {}), ...(d.customExerciseTimers || {}) },
                      weeklyWorkoutGoal: d.weeklyWorkoutGoal ?? state.store.weeklyWorkoutGoal ?? null,
                    });
                    showToast('Backup imported');
                  } catch {
                    showToast('Invalid backup file');
                  }
                };
                reader.readAsText(file);
              });
              inp.click();
            },
          }),
        ]),
      ]));
    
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
    
    if (state.logToDelete) {
      const { dateKey, log } = state.logToDelete;
      rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
        el('div', { className: 'neu-card modal-card stack-md' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Delete Workout Log?' }),
          el('p', { className: 'ex-reps', style: 'margin:0', textContent: `Remove ${log.dayTitle} from ${formatUkDate(dateKey)}? This updates your stats and cloud backup.` }),
          el('div', { className: 'btn-row' }, [
            el('button', { type: 'button', className: 'btn-secondary neu-btn', style: 'flex:1', textContent: 'Cancel', onClick: () => { state.logToDelete = null; render(); } }),
            el('button', { type: 'button', className: 'btn-danger', textContent: 'Delete', onClick: () => deleteWorkoutLog(dateKey, log.id) }),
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

  function renderProgressChartModal(rootEl) {
    if (!state.chartExerciseName) return;
    const exName = state.chartExerciseName;
    const unit = getWeightUnit(state.store);
    const points = getExerciseHistory(state.store.completedWorkoutLogs, exName);

    const body = [];
    if (!points.length) {
      body.push(el('p', { className: 'ex-reps', style: 'text-align:center;padding:1.25rem 0', textContent: 'Complete working sets of this exercise to plot your progress over time.' }));
    } else {
      const latest = points[points.length - 1];
      const best1rm = Math.max(...points.map((p) => p.est1RM));
      const bestW = Math.max(...points.map((p) => p.maxWeight));
      body.push(el('div', { className: 'stats-grid-3' }, [
        el('div', { className: 'neu-inset stat-tile' }, [
          el('div', { className: 'stat-val tabular-nums', style: 'font-size:1rem', textContent: `${bestW} ${unit}` }),
          el('div', { className: 'stat-lbl', textContent: 'Best' }),
        ]),
        el('div', { className: 'neu-inset stat-tile' }, [
          el('div', { className: 'stat-val tabular-nums', style: 'font-size:1rem;color:#ff2e93', textContent: `${best1rm}` }),
          el('div', { className: 'stat-lbl', textContent: `Est 1RM` }),
        ]),
        el('div', { className: 'neu-inset stat-tile' }, [
          el('div', { className: 'stat-val emerald tabular-nums', style: 'font-size:1rem', textContent: String(points.length) }),
          el('div', { className: 'stat-lbl', textContent: 'Sessions' }),
        ]),
      ]));

      // SVG line chart of Est. 1RM (or Best Weight)
      const W = 280;
      const H = 130;
      const padX = 16;
      const padY = 18;
      const vals = points.map((p) => p.est1RM || p.maxWeight);
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const span = maxV - minV || 10;
      const coords = points.map((p, i) => {
        const x = points.length === 1 ? W / 2 : padX + (i / (points.length - 1)) * (W - padX * 2);
        const y = H - padY - (((vals[i] - minV) / span) * (H - padY * 2));
        return { x, y, val: vals[i], dateKey: p.dateKey };
      });

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('class', 'progress-chart-svg');

      [0.25, 0.5, 0.75].forEach((frac) => {
        const gy = padY + frac * (H - padY * 2);
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', String(padX));
        line.setAttribute('x2', String(W - padX));
        line.setAttribute('y1', String(gy));
        line.setAttribute('y2', String(gy));
        line.setAttribute('stroke', 'rgba(255,255,255,0.06)');
        line.setAttribute('stroke-width', '1');
        svg.appendChild(line);
      });

      if (coords.length > 1) {
        const poly = document.createElementNS(SVG_NS, 'polyline');
        poly.setAttribute('fill', 'none');
        poly.setAttribute('stroke', '#ff2e93');
        poly.setAttribute('stroke-width', '2.5');
        poly.setAttribute('stroke-linecap', 'round');
        poly.setAttribute('stroke-linejoin', 'round');
        poly.setAttribute('points', coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '));
        svg.appendChild(poly);
      }

      coords.forEach((c) => {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', c.x.toFixed(1));
        dot.setAttribute('cy', c.y.toFixed(1));
        dot.setAttribute('r', '4');
        dot.setAttribute('fill', '#ff66b2');
        dot.setAttribute('stroke', '#171920');
        dot.setAttribute('stroke-width', '1.5');
        svg.appendChild(dot);
      });

      body.push(el('div', { className: 'neu-inset', style: 'border-radius:1rem;padding:0.75rem' }, [
        el('div', { className: 'top-bar-row', style: 'margin-bottom:0.35rem' }, [
          el('span', { style: 'font-size:0.6875rem;font-weight:700;color:#9ca3af', textContent: `Est. 1RM (${unit})` }),
          el('span', { className: 'tabular-nums', style: 'font-size:0.6875rem;font-weight:700;color:#d1d5db', textContent: `${formatUkDate(points[0].dateKey).slice(0, 5)} → ${formatUkDate(latest.dateKey).slice(0, 5)}` }),
        ]),
        svg,
      ]));

      const recentHist = points.slice().reverse().slice(0, 5).map((p) => el('div', { className: 'session-row neu-inset' }, [
        el('div', { style: 'min-width:0' }, [
          el('div', { style: 'font-size:0.8125rem;font-weight:700;color:#fff', textContent: formatUkDate(p.dateKey) }),
          el('div', { className: 'ex-reps tabular-nums', style: 'font-size:0.75rem', textContent: p.sets.map((s) => `${s.weight}×${s.reps}`).join(' · ') }),
        ]),
        el('span', { className: 'pr-1rm-pill tabular-nums', textContent: `${p.est1RM} ${unit}` }),
      ]));
      body.push(el('div', { className: 'stack-xs' }, recentHist));
    }

    rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
      el('div', { className: 'neu-card modal-card stack-md' }, [
        el('div', { className: 'top-bar-row' }, [
          el('h3', { style: 'margin:0;font-size:1.0625rem;font-weight:900;color:#fff;overflow-wrap:anywhere', textContent: exName }),
          el('button', { type: 'button', className: 'icon-btn-sq neu-btn', 'aria-label': 'Close chart', onClick: () => { state.chartExerciseName = null; render(); } }, [ICONS.close()]),
        ]),
        ...body,
        el('button', { type: 'button', className: 'btn-primary pink-grad', style: 'width:100%', textContent: 'Done', onClick: () => { state.chartExerciseName = null; render(); } }),
      ]),
    ]));
  }

  function renderSwapExerciseModal(rootEl) {
    if (state.swapTargetExIdx == null || !state.activeWorkout) return;
    const idx = state.swapTargetExIdx;
    const day = getSelectedDay();
    const curEx = day.exercises[idx];
    if (!curEx) return;

    const muscleToLib = { Chest: 'push', Back: 'pull', Legs: 'quads', Shoulders: 'shoulders', Arms: 'biceps', Core: 'core' };
    const libKey = muscleToLib[classifyMuscleGroup(curEx.name)] || 'push';
    const rawSuggestions = [
      ...(EXERCISE_LIBRARY[libKey]?.gym || []),
      ...(EXERCISE_LIBRARY[libKey]?.dumbbell || []),
      ...(libKey === 'biceps' ? EXERCISE_LIBRARY.triceps?.gym || [] : []),
      ...(libKey === 'quads' ? EXERCISE_LIBRARY.posterior?.gym || [] : []),
    ];
    const seen = new Set([curEx.name.toLowerCase()]);
    const suggestions = rawSuggestions
      .map((item) => item.name)
      .filter((name) => {
        const k = name.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 6);

    const customInp = el('input', {
      type: 'text',
      className: 'field-input neu-inset',
      placeholder: 'Or type any exercise name...',
      value: state.swapDraftName || '',
      onInput: (e) => { state.swapDraftName = e.target.value; },
    });

    rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
      el('div', { className: 'neu-card modal-card stack-md' }, [
        el('div', { className: 'top-bar-row' }, [
          el('div', { style: 'min-width:0' }, [
            el('h3', { style: 'margin:0;font-size:1.0625rem;font-weight:900;color:#fff', textContent: 'Swap Exercise' }),
            el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: `Replacing “${curEx.name}” for today only` }),
          ]),
          el('button', { type: 'button', className: 'icon-btn-sq neu-btn', 'aria-label': 'Close swap', onClick: () => { state.swapTargetExIdx = null; render(); } }, [ICONS.close()]),
        ]),
        el('div', { className: 'stack-xs' }, suggestions.map((name) => el('button', {
          type: 'button',
          className: 'ai-prompt neu-inset neu-btn',
          textContent: name,
          onClick: () => swapSessionExercise(idx, name),
        }))),
        el('div', { className: 'key-row' }, [
          customInp,
          el('button', {
            type: 'button',
            className: 'timer-ok-btn',
            style: 'min-height:2.75rem;padding:0 1rem;border-radius:0.875rem',
            textContent: 'Swap',
            onClick: () => swapSessionExercise(idx, state.swapDraftName),
          }),
        ]),
      ]),
    ]));
  }

  function renderExerciseDemoModal(rootEl) {
    if (!state.demoExerciseName) return;
    const exName = state.demoExerciseName;
    const info = findExercisePhotoInfo(exName);
    const body = [];

    if (info?.images?.length) {
      const labels = ['Start', 'Finish'];
      const photosGrid = el('div', { className: 'demo-photos-grid' }, info.images.slice(0, 2).map((url, idx) => {
        const img = document.createElement('img');
        img.src = url;
        img.alt = `${info.name} — ${labels[idx] || `Step ${idx + 1}`}`;
        img.className = 'demo-photo-img';
        return el('div', { className: 'demo-photo-card neu-inset' }, [
          img,
          el('span', { className: 'demo-photo-label', textContent: labels[idx] || `Step ${idx + 1}` }),
        ]);
      }));
      body.push(photosGrid);
      if (info.primaryMuscles?.length) {
        body.push(el('div', { className: 'recap-pr-row' },
          info.primaryMuscles.map((m) => el('span', { className: 'days-pill pink', style: 'text-transform:capitalize', textContent: m }))
        ));
      }
      if (info.instructions?.length) {
        body.push(el('div', { className: 'stack-xs demo-steps-box neu-inset' },
          info.instructions.map((step, i) => el('div', { className: 'demo-step', textContent: `${i + 1}. ${step}` }))
        ));
      }
    } else {
      body.push(el('p', { className: 'ex-reps', style: 'text-align:center;padding:1rem 0', textContent: 'No demo photo available offline for this exercise.' }));
    }

    rootEl.appendChild(el('div', { className: 'modal-backdrop' }, [
      el('div', { className: 'neu-card modal-card stack-md' }, [
        el('div', { className: 'top-bar-row' }, [
          el('div', { style: 'min-width:0' }, [
            el('h3', { style: 'margin:0;font-size:1.0625rem;font-weight:900;color:#fff;overflow-wrap:anywhere', textContent: exName }),
            info?.name && info.name.toLowerCase() !== exName.toLowerCase()
              ? el('p', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: `Matched: ${info.name}` })
              : null,
          ]),
          el('button', { type: 'button', className: 'icon-btn-sq neu-btn', 'aria-label': 'Close demo', onClick: () => { state.demoExerciseName = null; render(); } }, [ICONS.close()]),
        ]),
        ...body,
        el('button', { type: 'button', className: 'btn-primary pink-grad', style: 'width:100%', textContent: 'Done', onClick: () => { state.demoExerciseName = null; render(); } }),
      ]),
    ]));
  }

  function renderToast(rootEl) {
    if (state.toast) {
      rootEl.appendChild(el('div', { className: `toast-pill${state.rest.active ? ' above-rest' : ''}` }, [
        ICONS.checkCircle(),
        el('span', { textContent: state.toast }),
      ]));
    }
  }

  Object.assign(Gainz, { renderBuilderModal, renderSettingsModal, renderConfirmModals, renderProgressChartModal, renderSwapExerciseModal, renderExerciseDemoModal, renderRestBar, renderToast });
})(window.Gainz = window.Gainz || {});
