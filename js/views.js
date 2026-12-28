// Tab views and shared navigation chrome.

(function (Gainz) {
  const { SVG_NS, ROMAN, STORAGE_KEY, AI_EXAMPLE_PROMPTS, AI_COPY_PROMPT, el, ICONS, toDateKey, formatDuration, formatShortTimer, formatUkDate, parseTopRepTarget, getLastExerciseRecord, getExercisePRs, getWeightUnit, getWeeklyMuscleSets, getWeeklyStreak, state, getSelectedDay, persistStore, setActiveWorkout, setMainTab, showToast, render, clearDayChecks, initiateStart, finishDay, fillSetsFromLast, toggleWarmupSet, addSessionSet, removeSessionSet, swapSessionExercise, getTimerSec, setField, adjustField, toggleSet, openBuilder, duplicatePlan, handleAiGenerate, handleAiImport } = Gainz;

  let swipeStartX = null;

  function renderHeader() {
    const leftHeader = [];
    if (state.activeWorkout) {
      leftHeader.push(el('button', {
        type: 'button',
        className: 'live-pill',
        onClick: () => {
          state.selectedRoutineId = state.activeWorkout.routineId;
          state.activeTab = state.activeWorkout.dayId;
          setMainTab('workout');
        },
      }, [
        el('span', { className: 'ping-dot' }),
        el('span', { id: 'header-live-timer', className: 'font-mono tabular-nums', textContent: formatDuration(state.activeWorkout.durationSec) }),
      ]));
    }
    if (state.isOffline) {
      leftHeader.push(el('span', { className: 'offline-pill', textContent: 'Offline' }));
    }
    
    const header = el('header', { className: 'app-header' }, [
      el('div', { className: 'header-inner' }, [
        el('div', { className: 'header-left' }, leftHeader),
        el('div', { className: 'header-center' }, [
          el('button', { type: 'button', className: 'brand-btn', textContent: 'Gainz', onClick: () => setMainTab('plans') }),
        ]),
        el('div', { className: 'header-right' }, [
          el('button', {
            type: 'button',
            className: 'icon-btn neu-btn',
            'aria-label': 'Settings',
            title: 'Settings',
            onClick: () => { state.showSettingsModal = true; render(); },
          }, [ICONS.settings()]),
        ]),
      ]),
    ]);
    return header;
  }

  function renderPlansView(main, { allRoutines, monday, todayKey }) {
    const weekLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const stripButtons = weekLabels.map((label, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateKey = toDateKey(d);
      const isCompleted = (state.store.completedWorkoutLogs[dateKey] || []).length > 0;
      const isToday = dateKey === todayKey;
      return el('button', {
        type: 'button',
        className: `week-day-btn${isCompleted ? ' completed' : isToday ? ' today' : ' neu-btn'}`,
        onClick: () => { state.selectedCalDay = dateKey; setMainTab('calendar'); },
      }, [
        el('span', { className: 'week-day-label', textContent: label }),
        el('span', { className: 'week-day-num tabular-nums', textContent: String(d.getDate()) }),
        isCompleted ? el('span', { className: 'week-day-dot', 'aria-hidden': 'true' }) : null,
      ]);
    });
    
    main.appendChild(el('div', { className: 'neu-card week-strip' }, [el('div', { className: 'week-grid' }, stripButtons)]));
    const totalPlansCount = allRoutines.length;
    const totalPlanDays = allRoutines.reduce((sum, p) => sum + (p.days?.length || 0), 0);
    main.appendChild(el('div', { className: 'plans-hero' }, [
      el('div', { className: 'plans-hero-row' }, [
        el('h2', { className: 'plans-hero-title', textContent: 'Workouts' }),
        el('button', {
          type: 'button',
          className: 'plus-fab pink-grad',
          'aria-label': 'New Plan',
          title: 'New Plan',
          onClick: () => openBuilder(),
        }, [ICONS.plus()]),
      ]),
    ]));
    
    const planList = el('div', { className: 'stack-sm' });
    allRoutines.forEach((plan) => {
      const isPlanActive = state.activeWorkout?.routineId === plan.id;
      const isMenuOpen = state.openMenuPlanId === plan.id;
      const dayCount = plan.days?.length || 0;
      const exCount = (plan.days || []).reduce((sum, d) => sum + (d.exercises?.length || 0), 0);
    
      const meta = [el('span', { className: 'day-kicker', textContent: `${dayCount} ${dayCount === 1 ? 'Day' : 'Days'}` })];
      if (isPlanActive) meta.push(el('span', { className: 'day-live' }, [el('span', { className: 'ping-dot' }), el('span', { textContent: 'Active' })]));
    
      const card = el('div', {
        role: 'button',
        tabIndex: 0,
        className: `day-card-styled neu-card neu-btn${isPlanActive ? ' active-ring is-live' : ''}`,
        onClick: () => {
          state.openMenuPlanId = null;
          state.selectedRoutineId = plan.id;
          setMainTab('days');
        },
        onKeyDown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            state.openMenuPlanId = null;
            state.selectedRoutineId = plan.id;
            setMainTab('days');
          }
        },
      }, [
        el('div', { style: 'min-width:0;flex:1' }, [
          el('div', { className: 'day-meta' }, meta),
          el('h3', { className: 'plan-title', style: 'margin:0.125rem 0 0', textContent: plan.name }),
          el('p', { className: 'day-sub', style: 'margin:0.125rem 0 0', textContent: `${exCount} exercises${plan.tagline ? ` · ${plan.tagline}` : ''}` }),
        ]),
        el('div', { className: 'card-actions' }, [
          el('button', {
            type: 'button',
            className: `icon-btn-sq${isMenuOpen ? ' active' : ' neu-inset'}`,
            'aria-label': 'Plan options',
            onClick: (e) => {
              e.stopPropagation();
              state.openMenuPlanId = isMenuOpen ? null : plan.id;
              render();
            },
          }, [ICONS.moreVert()]),
          el('div', { className: 'chevron-box neu-inset' }, [ICONS.chevRight()]),
        ]),
      ]);
    
      const wrapChildren = [card];
      if (isMenuOpen) {
        const pop = el('div', { className: 'menu-popover neu-card stack-xs', onClick: (e) => e.stopPropagation() }, [
          el('button', { type: 'button', className: 'menu-item', onClick: () => openBuilder(plan) }, [ICONS.edit(), el('span', { textContent: 'Edit' })]),
          el('button', { type: 'button', className: 'menu-item', onClick: () => duplicatePlan(plan) }, [ICONS.duplicate(), el('span', { textContent: 'Duplicate' })]),
          el('button', {
            type: 'button',
            className: 'menu-item danger',
            disabled: !!plan.isBuiltIn,
            onClick: () => { state.openMenuPlanId = null; state.planToDelete = plan; render(); },
          }, [ICONS.trash(), el('span', { textContent: 'Delete' })]),
        ]);
        wrapChildren.push(pop);
      }
      planList.appendChild(el('div', { className: 'plan-wrap' }, wrapChildren));
    });
    main.appendChild(planList);
  }

  function renderDaysView(main, { activeRoutine, activeDays, doneDayIdsThisWeek }) {
    const isMenuOpen = state.openMenuPlanId === activeRoutine.id;
    const totalExercises = activeDays.reduce((sum, d) => sum + (d.exercises?.length || 0), 0);
    
    const heroTopChildren = [
      el('button', {
        type: 'button',
        className: 'icon-btn-sq neu-inset',
        'aria-label': 'Back to Workouts',
        title: 'Back to Workouts',
        onClick: () => setMainTab('plans'),
      }, [ICONS.chevLeft()]),
      el('button', {
        type: 'button',
        className: `icon-btn-sq${isMenuOpen ? ' active' : ' neu-inset'}`,
        'aria-label': 'Plan options',
        onClick: () => { state.openMenuPlanId = isMenuOpen ? null : activeRoutine.id; render(); },
      }, [ICONS.moreVert()]),
    ];
    if (isMenuOpen) {
      const items = [
        el('button', { type: 'button', className: 'menu-item', onClick: () => duplicatePlan(activeRoutine) }, [ICONS.duplicate(), el('span', { textContent: 'Duplicate' })]),
      ];
      if (!activeRoutine.isBuiltIn) {
        items.push(el('button', { type: 'button', className: 'menu-item', onClick: () => openBuilder(activeRoutine) }, [ICONS.edit(), el('span', { textContent: 'Edit' })]));
      }
      items.push(el('button', {
        type: 'button',
        className: 'menu-item danger',
        disabled: !!activeRoutine.isBuiltIn,
        onClick: () => { state.openMenuPlanId = null; state.planToDelete = activeRoutine; render(); },
      }, [ICONS.trash(), el('span', { textContent: 'Delete' })]));
      heroTopChildren.push(el('div', { className: 'menu-popover days-pos neu-card stack-xs' }, items));
    }
    
    const heroMeta = [
      el('span', { className: 'days-pill pink', textContent: `${activeDays.length} ${activeDays.length === 1 ? 'Day' : 'Days'}` }),
      el('span', { className: 'days-pill', textContent: `${totalExercises} exercises` }),
    ];
    if (activeRoutine.tagline) {
      heroMeta.push(el('span', { className: 'days-pill', textContent: activeRoutine.tagline }));
    }
    
    main.appendChild(el('div', { className: 'days-hero' }, [
      el('div', { className: 'days-hero-top' }, heroTopChildren),
      el('h2', { className: 'days-hero-title', textContent: activeRoutine.name }),
    ]));
    
    const daysStack = el('div', { className: 'stack-sm' });
    activeDays.forEach((day, idx) => {
      const isLive = state.activeWorkout?.dayId === day.id;
      const isDone = doneDayIdsThisWeek.has(day.id);
      const shortName = day.title.includes(':') ? day.title.split(':')[1].trim() : day.title;
    
      const meta = [el('span', { className: 'day-kicker', textContent: `Day ${idx + 1}` })];
      if (isLive) meta.push(el('span', { className: 'day-live' }, [el('span', { className: 'ping-dot' }), el('span', { textContent: 'Active' })]));
      else if (isDone) meta.push(el('span', { className: 'day-done', textContent: 'Done this week' }));
    
      daysStack.appendChild(el('button', {
        type: 'button',
        className: `day-card-styled neu-card neu-btn day-card${isLive ? ' active-ring is-live' : ''}${isDone ? ' is-done' : ''}`,
        onClick: () => { state.activeTab = day.id; setMainTab('workout'); },
      }, [
        el('div', { className: 'day-card-left' }, [
          el('div', { className: 'day-index-badge', textContent: isDone && !isLive ? '✓' : ROMAN[idx] || String(idx + 1) }),
          el('div', { style: 'min-width:0' }, [
            el('div', { className: 'day-meta' }, meta),
            el('h3', { className: 'plan-title', style: 'margin:0.125rem 0 0', textContent: shortName }),
            el('p', { className: 'day-sub', style: 'margin:0.125rem 0 0', textContent: `${day.exercises.length} exercises` }),
          ]),
        ]),
        el('div', { className: 'chevron-box neu-inset' }, [ICONS.chevRight()]),
      ]));
    });
    main.appendChild(daysStack);
  }

  function renderWorkoutView(main, { selectedDay, isSessionActive }) {
    if (!isSessionActive) {
      const dayTitle = selectedDay.title.split(':')[1]?.trim() || selectedDay.title;
      main.appendChild(el('div', { className: 'days-hero' }, [
        el('div', { className: 'days-hero-top' }, [
          el('button', {
            type: 'button',
            className: 'icon-btn-sq neu-inset',
            'aria-label': 'Back to All Days',
            title: 'Back to All Days',
            onClick: () => setMainTab('days'),
          }, [ICONS.chevLeft()]),
        ]),
        el('h2', { className: 'days-hero-title', textContent: dayTitle }),
      ]));
    
      main.appendChild(el('button', { type: 'button', className: 'start-btn', onClick: () => initiateStart(selectedDay.id) }, [ICONS.play(), el('span', { textContent: 'Start Workout' })]));
    
      selectedDay.exercises.forEach((ex) => {
        main.appendChild(el('div', { className: 'neu-card ex-preview-card' }, [
          el('div', { style: 'min-width:0' }, [
            el('h3', { className: 'ex-name', textContent: ex.name }),
            el('p', { className: 'ex-reps', textContent: `${ex.sets} sets × ${ex.reps} reps` }),
          ]),
          el('span', { className: 'timer-chip neu-inset tabular-nums' }, [ICONS.clock(), el('span', { textContent: formatShortTimer(getTimerSec(ex)) })]),
        ]));
      });
    } else {
      const safeIdx = Math.min(state.currentExIdx, Math.max(0, selectedDay.exercises.length - 1));
      const ex = selectedDay.exercises[safeIdx];
      const noteOpen = !!state.expandedNotes[ex.id];
      const noteText = state.store.userNotes[ex.id] ?? ex.note ?? '';
    
      const dots = selectedDay.exercises.map((item, idx) => {
        const allDone = Array.from({ length: item.sets }).every((_, sIdx) => !!state.store.completedSets[`${item.id}_set_${sIdx}`]);
        return el('button', {
          type: 'button',
          className: `dot-btn${idx === safeIdx ? ' current' : allDone ? ' done' : ''}`,
          'aria-label': `Go to ${item.name}`,
          onClick: () => { state.currentExIdx = idx; render(); },
        });
      });
    
      const rightControls = [];
      if (state.editingTimerExId === ex.id) {
        const mInp = el('input', {
          type: 'number',
          inputMode: 'numeric',
          min: '0',
          max: '59',
          className: 'timer-edit-input',
          value: String(state.timerDraft.m),
          onInput: (e) => { state.timerDraft.m = e.target.value; },
        });
        const sInp = el('input', {
          type: 'number',
          inputMode: 'numeric',
          min: '0',
          max: '59',
          className: 'timer-edit-input',
          value: String(state.timerDraft.s),
          onInput: (e) => { state.timerDraft.s = e.target.value; },
        });
        rightControls.push(el('div', { className: 'timer-edit-box neu-inset' }, [
          mInp,
          el('span', { style: 'font-size:0.75rem;color:#9ca3af', textContent: 'm' }),
          sInp,
          el('span', { style: 'font-size:0.75rem;color:#9ca3af', textContent: 's' }),
          el('button', {
            type: 'button',
            className: 'timer-ok-btn',
            textContent: 'OK',
            onClick: () => {
              const total = Math.max(5, (parseInt(state.timerDraft.m, 10) || 0) * 60 + (parseInt(state.timerDraft.s, 10) || 0));
              state.editingTimerExId = null;
              setField('customExerciseTimers', ex.id, total);
            },
          }),
        ]));
      } else {
        rightControls.push(el('button', {
          type: 'button',
          className: 'timer-chip neu-btn',
          style: 'cursor:pointer',
          onClick: () => {
            const sec = getTimerSec(ex);
            state.timerDraft = { m: Math.floor(sec / 60), s: sec % 60 };
            state.editingTimerExId = ex.id;
            render();
          },
        }, [ICONS.clock(), el('span', { textContent: formatShortTimer(getTimerSec(ex)) })]));
      }
    
      rightControls.push(el('button', {
        type: 'button',
        className: `icon-btn-sq${noteOpen ? ' active' : ' neu-btn'}`,
        'aria-label': 'Toggle notes',
        onClick: () => { state.expandedNotes[ex.id] = !noteOpen; render(); },
      }, [ICONS.edit()]));
    
      const unit = getWeightUnit(state.store);
      const warmups = state.activeWorkout?.warmupKeys || {};
      const lastRec = getLastExerciseRecord(state.store.completedWorkoutLogs, ex.id, ex.name);
      const topTarget = parseTopRepTarget(ex.reps);
      const canOverload = !!(
        lastRec
        && lastRec.sets.length >= ex.sets
        && topTarget > 0
        && lastRec.sets.every((s) => (parseFloat(s.weight) || 0) > 0 && (parseInt(s.reps, 10) || 0) >= topTarget)
      );
      const suggestWeight = canOverload
        ? Number((Math.max(...lastRec.sets.map((s) => parseFloat(s.weight) || 0)) + 2.5).toFixed(1))
        : 0;

      const setsStack = el('div', { className: 'stack-sm', style: 'flex:1' });
      for (let i = 0; i < ex.sets; i++) {
        const key = `${ex.id}_set_${i}`;
        const done = !!state.store.completedSets[key];
        const isWarmup = !!warmups[key];
        const prevSet = lastRec?.sets?.[i] || null;
        const wInp = el('input', {
          type: 'number',
          inputMode: 'decimal',
          step: '0.5',
          min: '0',
          placeholder: prevSet?.weight > 0 ? String(prevSet.weight) : '0',
          className: 'stepper-input tabular-nums',
          value: state.store.setWeights[key] || '',
          onChange: (e) => setField('setWeights', key, e.target.value),
        });
        const rInp = el('input', {
          type: 'number',
          inputMode: 'numeric',
          min: '0',
          placeholder: prevSet?.reps > 0 ? String(prevSet.reps) : '0',
          className: 'stepper-input tabular-nums',
          value: state.store.setReps[key] || '',
          onChange: (e) => setField('setReps', key, e.target.value),
        });
    
        setsStack.appendChild(el('div', { className: `set-box neu-inset${done ? ' done' : ''}${isWarmup ? ' warmup' : ''}` }, [
          el('div', { className: 'set-label-row' }, [
            el('div', { style: 'display:flex;align-items:center;gap:0.45rem' }, [
              el('span', { className: 'set-label', style: 'margin-bottom:0', textContent: isWarmup ? `Set ${i + 1} · Warm-up` : `Set ${i + 1}` }),
              el('button', {
                type: 'button',
                className: `warmup-btn${isWarmup ? ' active' : ''}`,
                title: 'Toggle warm-up set (excluded from PRs)',
                'aria-label': 'Toggle warm-up set',
                textContent: 'W',
                onClick: () => toggleWarmupSet(ex, i),
              }),
            ]),
            prevSet ? el('span', { className: 'prev-set-hint tabular-nums', textContent: `Prev: ${prevSet.weight} ${unit} × ${prevSet.reps}` }) : null,
          ]),
          el('div', { className: 'stepper-grid' }, [
            el('div', {}, [
              el('label', { className: 'stepper-field-label', textContent: `Weight (${unit})` }),
              el('div', { className: 'stepper-control' }, [
                el('button', { type: 'button', className: 'stepper-btn neu-btn', 'aria-label': 'Decrease weight', onClick: () => adjustField('setWeights', key, unit === 'lb' ? -5 : -2.5, true) }, [ICONS.minus()]),
                wInp,
                el('button', { type: 'button', className: 'stepper-btn neu-btn', 'aria-label': 'Increase weight', onClick: () => adjustField('setWeights', key, unit === 'lb' ? 5 : 2.5, true) }, [ICONS.plus()]),
              ]),
            ]),
            el('div', {}, [
              el('label', { className: 'stepper-field-label', textContent: 'Reps' }),
              el('div', { className: 'stepper-control' }, [
                el('button', { type: 'button', className: 'stepper-btn neu-btn', 'aria-label': 'Decrease reps', onClick: () => adjustField('setReps', key, -1, false) }, [ICONS.minus()]),
                rInp,
                el('button', { type: 'button', className: 'stepper-btn neu-btn', 'aria-label': 'Increase reps', onClick: () => adjustField('setReps', key, 1, false) }, [ICONS.plus()]),
              ]),
            ]),
          ]),
          el('button', {
            type: 'button',
            className: `complete-set-btn${done ? ' done' : ' neu-btn'}`,
            onClick: () => toggleSet(ex, i),
          }, [ICONS.check(), el('span', { textContent: done ? 'Completed' : 'Complete Set' })]),
        ]));
      }
    
      const activeCardChildren = [
        el('div', { className: 'active-ex-head' }, [
          el('div', { style: 'min-width:0' }, [
            el('h2', { className: 'active-ex-title', textContent: ex.name }),
            el('p', { className: 'ex-reps', textContent: `${ex.sets} sets × ${ex.reps} reps` }),
          ]),
          el('div', { className: 'card-actions' }, rightControls),
        ]),
      ];

      if (lastRec) {
        const shortDate = formatUkDate(lastRec.dateKey).slice(0, 5);
        const summary = lastRec.sets.map((s) => `${s.weight}×${s.reps}`).join(', ');
        const hasEmptyInputs = Array.from({ length: ex.sets }).some((_, idx) => {
          const k = `${ex.id}_set_${idx}`;
          return !state.store.setWeights[k] || !state.store.setReps[k];
        });
        activeCardChildren.push(el('div', { className: 'last-rec-bar neu-inset' }, [
          el('div', { className: 'last-rec-text tabular-nums', textContent: `Last (${shortDate}): ${summary}` }),
          hasEmptyInputs ? el('button', {
            type: 'button',
            className: 'ai-link-btn',
            textContent: 'Fill',
            onClick: () => fillSetsFromLast(ex, lastRec.sets),
          }) : null,
        ]));
        if (canOverload && suggestWeight > 0) {
          activeCardChildren.push(el('div', { className: 'overload-pill', textContent: `↑ Hit all reps last time — try ${suggestWeight} ${unit}` }));
        }
      }

      if (state.editingTimerExId === ex.id) {
        const presetRow = el('div', { className: 'preset-row' }, [
          { label: '60s', sec: 60 },
          { label: '90s', sec: 90 },
          { label: '2m', sec: 120 },
          { label: '3m', sec: 180 },
        ].map((p) => el('button', {
          type: 'button',
          className: `preset-chip neu-inset neu-btn${getTimerSec(ex) === p.sec ? ' active' : ''}`,
          textContent: p.label,
          onClick: () => {
            state.editingTimerExId = null;
            setField('customExerciseTimers', ex.id, p.sec);
          },
        })));
        activeCardChildren.push(presetRow);
      }
    
      if (noteOpen) {
        activeCardChildren.push(el('textarea', {
          rows: '2',
          className: 'note-textarea neu-inset',
          placeholder: 'Add form cue or note...',
          value: noteText,
          onChange: (e) => setField('userNotes', ex.id, e.target.value),
        }));
      }
      activeCardChildren.push(setsStack);

      activeCardChildren.push(el('div', { className: 'session-tools-row' }, [
        el('button', {
          type: 'button',
          className: 'session-tool-btn neu-inset neu-btn',
          disabled: ex.sets <= 1,
          textContent: '− Set',
          onClick: () => removeSessionSet(safeIdx),
        }),
        el('button', {
          type: 'button',
          className: 'session-tool-btn neu-inset neu-btn',
          disabled: ex.sets >= 12,
          textContent: '+ Set',
          onClick: () => addSessionSet(safeIdx),
        }),
        el('button', {
          type: 'button',
          className: 'session-tool-btn neu-inset neu-btn swap-tool',
          textContent: '⇄ Swap',
          onClick: () => {
            state.swapTargetExIdx = safeIdx;
            state.swapDraftName = '';
            render();
          },
        }),
      ]));
    
      const activeShell = el('div', {
        className: 'active-shell',
        onTouchstart: (e) => { swipeStartX = e.touches?.[0]?.clientX ?? null; },
        onTouchend: (e) => {
          if (swipeStartX == null) return;
          const delta = (e.changedTouches?.[0]?.clientX ?? swipeStartX) - swipeStartX;
          swipeStartX = null;
          if (Math.abs(delta) < 50) return;
          state.currentExIdx = delta < 0
            ? Math.min(selectedDay.exercises.length - 1, state.currentExIdx + 1)
            : Math.max(0, state.currentExIdx - 1);
          render();
        },
      }, [
        el('div', { className: 'neu-card progress-card' }, [
          el('div', { className: 'progress-top' }, [
            el('button', {
              type: 'button',
              className: 'cancel-btn neu-btn',
              textContent: 'Cancel',
              onClick: () => {
                state.store = { ...state.store, completedSets: clearDayChecks(selectedDay) };
                persistStore(true);
                state.currentExIdx = 0;
                setActiveWorkout(null);
              },
            }),
            el('span', { className: 'step-counter tabular-nums', textContent: `${safeIdx + 1} / ${selectedDay.exercises.length}` }),
            el('button', {
              type: 'button',
              className: 'finish-btn pink-grad',
              onClick: () => finishDay(selectedDay.id),
            }, [
              ICONS.checkCircle(),
              el('span', { id: 'finish-timer-label', className: 'font-mono tabular-nums', textContent: `Finish · ${formatDuration(state.activeWorkout.durationSec)}` }),
            ]),
          ]),
          el('div', { className: 'dots-row' }, dots),
        ]),
        el('div', { className: 'neu-card active-ex-card' }, activeCardChildren),
      ]);
      main.appendChild(activeShell);
    }
  }

  function renderInsightsView(main, { monday, weeklyGoal, totalWorkouts, totalVolumeKg, maxWeight, maxExercise, workoutsThisWeek }) {
    const allLogs = Object.entries(state.store.completedWorkoutLogs)
      .flatMap(([dateKey, logs]) => logs.map((l) => ({ ...l, dateKey })))
      .sort((a, b) => Number(b.id) - Number(a.id));
    
    const totalDurationSec = allLogs.reduce((sum, l) => sum + (l.durationSec || 0), 0);
    const avgDurationMin = totalWorkouts > 0 ? Math.round(totalDurationSec / totalWorkouts / 60) : 0;
    const totalSetsAllTime = allLogs.reduce((sum, l) => sum + (l.setsCompleted || 0), 0);
    const weeklyPct = Math.min(100, Math.round((workoutsThisWeek / weeklyGoal) * 100));
    
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dailyVolume = dayLabels.map((label, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const vol = (state.store.completedWorkoutLogs[toDateKey(d)] || []).reduce((s, l) => s + (l.sessionVolumeKg || 0), 0);
      return { label, vol };
    });
    const maxDailyVol = Math.max(100, ...dailyVolume.map((d) => d.vol));
    
    const ringRadius = 40;
    const ringCirc = 2 * Math.PI * ringRadius;
    const ringOffset = ringCirc - (weeklyPct / 100) * ringCirc;
    
    const ringSvg = document.createElementNS(SVG_NS, 'svg');
    ringSvg.setAttribute('viewBox', '0 0 100 100');
    ringSvg.style.width = '6rem';
    ringSvg.style.height = '6rem';
    ringSvg.style.transform = 'rotate(-90deg)';
    
    const defs = document.createElementNS(SVG_NS, 'defs');
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', 'gainzNeuRing');
    grad.setAttribute('x1', '0%');
    grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%');
    grad.setAttribute('y2', '100%');
    const s1 = document.createElementNS(SVG_NS, 'stop');
    s1.setAttribute('offset', '0%');
    s1.setAttribute('stop-color', '#ff66b2');
    const s2 = document.createElementNS(SVG_NS, 'stop');
    s2.setAttribute('offset', '100%');
    s2.setAttribute('stop-color', '#ff1493');
    grad.append(s1, s2);
    defs.appendChild(grad);
    
    const cBg = document.createElementNS(SVG_NS, 'circle');
    cBg.setAttribute('cx', '50');
    cBg.setAttribute('cy', '50');
    cBg.setAttribute('r', String(ringRadius));
    cBg.setAttribute('fill', 'none');
    cBg.setAttribute('stroke', 'rgba(255,255,255,0.04)');
    cBg.setAttribute('stroke-width', '10');
    
    const cFg = document.createElementNS(SVG_NS, 'circle');
    cFg.setAttribute('cx', '50');
    cFg.setAttribute('cy', '50');
    cFg.setAttribute('r', String(ringRadius));
    cFg.setAttribute('fill', 'none');
    cFg.setAttribute('stroke', 'url(#gainzNeuRing)');
    cFg.setAttribute('stroke-width', '10');
    cFg.setAttribute('stroke-linecap', 'round');
    cFg.setAttribute('stroke-dasharray', String(ringCirc));
    cFg.setAttribute('stroke-dashoffset', String(ringOffset));
    ringSvg.append(defs, cBg, cFg);
    
    main.appendChild(el('div', { className: 'plans-hero' }, [
      el('div', { className: 'plans-hero-row' }, [
        el('h2', { className: 'plans-hero-title', textContent: 'Insights' }),
        el('button', { type: 'button', className: 'back-btn neu-inset', onClick: () => setMainTab('calendar') }, [ICONS.calendar(), el('span', { textContent: 'History' })]),
      ]),
    ]));
    
    const goalNum = el('div', { className: 'goal-num tabular-nums' }, [String(workoutsThisWeek)]);
    goalNum.appendChild(el('span', { className: 'goal-denom', textContent: ` / ${weeklyGoal}` }));
    
    const unit = getWeightUnit(state.store);
    const streak = getWeeklyStreak(state.store.completedWorkoutLogs, weeklyGoal);
    const muscleCounts = getWeeklyMuscleSets(state.store.completedWorkoutLogs, monday);

    main.appendChild(el('div', { className: 'neu-card insights-card goal-row' }, [
      el('div', { style: 'min-width:0' }, [
        el('div', { style: 'display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap' }, [
          el('div', { className: 'goal-kicker' }, [ICONS.fire(), el('span', { textContent: 'This Week' })]),
          streak > 0 ? el('span', { className: 'streak-pill tabular-nums', textContent: `🔥 ${streak} wk streak` }) : null,
        ]),
        goalNum,
        el('p', { className: 'goal-sub', textContent: workoutsThisWeek >= weeklyGoal ? 'Weekly goal smashed!' : `${weeklyGoal - workoutsThisWeek} workout${weeklyGoal - workoutsThisWeek === 1 ? '' : 's'} left this week` }),
      ]),
      el('div', { className: 'ring-wrap neu-inset' }, [ringSvg, el('span', { className: 'ring-pct tabular-nums', textContent: `${weeklyPct}%` })]),
    ]));
    
    main.appendChild(el('div', { className: 'stats-grid-3' }, [
      el('div', { className: 'neu-card stat-tile' }, [
        el('div', { className: 'stat-icon' }, [ICONS.activity()]),
        el('div', { className: 'stat-val tabular-nums', textContent: totalVolumeKg >= 1000 ? `${(totalVolumeKg / 1000).toFixed(1)}t` : `${Math.round(totalVolumeKg)}` }),
        el('div', { className: 'stat-lbl', textContent: 'Volume' }),
      ]),
      el('div', { className: 'neu-card stat-tile' }, [
        el('div', { className: 'stat-icon' }, [ICONS.checkCircle()]),
        el('div', { className: 'stat-val emerald tabular-nums', textContent: String(totalWorkouts) }),
        el('div', { className: 'stat-lbl', textContent: 'Sessions' }),
      ]),
      el('div', { className: 'neu-card stat-tile' }, [
        el('div', { className: 'stat-icon', style: 'color:#818cf8' }, [ICONS.clock()]),
        el('div', { className: 'stat-val tabular-nums', textContent: `${avgDurationMin}m` }),
        el('div', { className: 'stat-lbl', textContent: 'Avg Time' }),
      ]),
    ]));
    
    const barsEl = el('div', { className: 'chart-bars' });
    dailyVolume.forEach((d) => {
      const barPct = d.vol > 0 ? Math.max(12, Math.round((d.vol / maxDailyVol) * 100)) : 8;
      const fill = el('div', { className: `chart-fill${d.vol > 0 ? ' has-vol' : ''}` });
      fill.style.height = `${barPct}%`;
      barsEl.appendChild(el('div', { className: 'chart-col' }, [
        el('div', { className: 'chart-track neu-inset' }, [fill]),
        el('span', { className: 'week-day-label', textContent: d.label }),
      ]));
    });
    
    main.appendChild(el('div', { className: 'neu-card insights-card stack-sm' }, [
      el('div', { className: 'top-bar-row' }, [
        el('span', { style: 'font-size:0.875rem;font-weight:900;color:#fff', textContent: 'Weekly Volume' }),
        el('span', { className: 'preview-meta tabular-nums', style: 'font-size:0.75rem;font-weight:700', textContent: `${Math.round(dailyVolume.reduce((s, d) => s + d.vol, 0)).toLocaleString()} ${unit}` }),
      ]),
      barsEl,
    ]));

    const muscleEntries = Object.entries(muscleCounts);
    const totalMuscleSets = muscleEntries.reduce((s, [, v]) => s + v, 0);
    if (totalMuscleSets > 0) {
      const maxMuscle = Math.max(1, ...muscleEntries.map(([, v]) => v));
      const muscleRows = muscleEntries.map(([label, count]) => {
        const fill = el('div', { className: `muscle-bar-fill${count > 0 ? ' has-val' : ''}` });
        fill.style.width = `${count > 0 ? Math.max(8, Math.round((count / maxMuscle) * 100)) : 0}%`;
        return el('div', { className: 'muscle-row' }, [
          el('span', { className: 'muscle-label', textContent: label }),
          el('div', { className: 'muscle-track neu-inset' }, [fill]),
          el('span', { className: 'muscle-val tabular-nums', textContent: `${count}` }),
        ]);
      });
      main.appendChild(el('div', { className: 'neu-card insights-card stack-sm' }, [
        el('div', { className: 'top-bar-row' }, [
          el('span', { style: 'font-size:0.875rem;font-weight:900;color:#fff', textContent: 'Sets by Muscle (This Week)' }),
          el('span', { style: 'font-size:0.75rem;font-weight:700;color:#6b7280', textContent: `${totalMuscleSets} sets` }),
        ]),
        el('div', { className: 'stack-xs' }, muscleRows),
      ]));
    }
    
    main.appendChild(el('div', { className: 'neu-card pr-card' }, [
      el('div', { className: 'pr-left' }, [
        el('div', { className: 'pr-icon-box neu-inset' }, [ICONS.trophy()]),
        el('div', { style: 'min-width:0' }, [
          el('div', { style: 'font-size:0.75rem;font-weight:900;text-transform:uppercase;letter-spacing:0.05em;color:#fbbf24', textContent: 'Personal Best' }),
          el('div', { className: 'plan-title', style: 'font-size:1rem', textContent: maxWeight > 0 ? maxExercise : 'Log a lift to set PR' }),
        ]),
      ]),
      el('div', { className: 'pr-val tabular-nums', textContent: maxWeight > 0 ? `${maxWeight} ${unit}` : '—' }),
    ]));
    
    const exercisePRs = getExercisePRs(state.store.completedWorkoutLogs);
    const prLimit = state.showAllPRs ? exercisePRs.length : 5;
    if (exercisePRs.length > 0) {
      const prRows = exercisePRs.slice(0, prLimit).map((pr) => el('button', {
        type: 'button',
        className: 'session-row neu-inset session-row-btn',
        onClick: () => { state.chartExerciseName = pr.name; render(); },
      }, [
        el('div', { style: 'min-width:0;flex:1;text-align:left' }, [
          el('div', { style: 'font-size:0.875rem;font-weight:700;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', textContent: pr.name }),
          el('div', { style: 'font-size:0.6875rem;font-weight:600;color:#9ca3af', textContent: `Best: ${pr.maxWeight} ${unit}${pr.maxWeightReps > 0 ? ` × ${pr.maxWeightReps}` : ''} · ${formatUkDate(pr.maxWeightDate)}` }),
        ]),
        pr.est1RM > 0
          ? el('span', { className: 'pr-1rm-pill tabular-nums', textContent: `${pr.est1RM} ${unit} 1RM` })
          : el('span', { className: 'pr-1rm-pill tabular-nums', textContent: `${pr.maxWeight} ${unit}` }),
      ]));
      const prHeadRight = exercisePRs.length > 5
        ? el('button', {
            type: 'button',
            className: 'ai-link-btn',
            textContent: state.showAllPRs ? 'Show less' : `Show all (${exercisePRs.length})`,
            onClick: () => { state.showAllPRs = !state.showAllPRs; render(); },
          })
        : el('span', { style: 'font-size:0.75rem;font-weight:700;color:#6b7280', textContent: `${exercisePRs.length} lift${exercisePRs.length === 1 ? '' : 's'}` });
      main.appendChild(el('div', { className: 'neu-card insights-card stack-sm' }, [
        el('div', { className: 'top-bar-row' }, [
          el('span', { style: 'font-size:0.875rem;font-weight:900;color:#fff', textContent: 'Exercise PRs' }),
          prHeadRight,
        ]),
        el('div', { className: 'stack-xs' }, prRows),
      ]));
    }

    if (allLogs.length > 0) {
      const rows = allLogs.slice(0, 3).map((log) => el('button', {
        type: 'button',
        className: 'session-row neu-inset session-row-btn',
        onClick: () => {
          const [y, m] = log.dateKey.split('-').map(Number);
          if (y && m) state.calDate = new Date(y, m - 1, 1);
          state.selectedCalDay = log.dateKey;
          state.expandedLogId = log.id;
          setMainTab('calendar');
        },
      }, [
        el('div', { style: 'min-width:0;text-align:left' }, [
          el('div', { style: 'font-size:0.875rem;font-weight:700;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', textContent: log.dayTitle }),
          el('div', { style: 'font-size:0.6875rem;font-weight:600;color:#9ca3af', textContent: `${formatUkDate(log.dateKey)} · ${log.setsCompleted} sets · ${Math.round(log.sessionVolumeKg || 0).toLocaleString()} kg` }),
        ]),
        el('span', { className: 'font-mono', style: 'font-size:0.75rem;font-weight:700;color:#34d399;flex-shrink:0', textContent: formatDuration(log.durationSec) }),
      ]));
      main.appendChild(el('div', { className: 'neu-card insights-card stack-sm' }, [
        el('div', { className: 'top-bar-row' }, [
          el('span', { style: 'font-size:0.875rem;font-weight:900;color:#fff', textContent: 'Recent Sessions' }),
          el('span', { style: 'font-size:0.75rem;font-weight:700;color:#6b7280', textContent: `${totalSetsAllTime} total sets` }),
        ]),
        el('div', { className: 'stack-xs' }, rows),
      ]));
    }
  }

  function renderCalendarView(main, { todayKey }) {
    const calYear = state.calDate.getFullYear();
    const calMonth = state.calDate.getMonth();
    const monthLabel = state.calDate.toLocaleString('default', { month: 'long' });
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const firstWeekday = new Date(calYear, calMonth, 1).getDay();
    const activeDateKey = state.selectedCalDay || todayKey;
    const activeDayLogs = state.store.completedWorkoutLogs[activeDateKey] || [];
    
    let monthSessions = 0;
    let monthVolume = 0;
    let monthSets = 0;
    Object.entries(state.store.completedWorkoutLogs).forEach(([k, logs]) => {
      const [y, m] = k.split('-').map(Number);
      if (y === calYear && m === calMonth + 1) {
        logs.forEach((l) => { monthSessions++; monthVolume += l.sessionVolumeKg || 0; monthSets += l.setsCompleted || 0; });
      }
    });
    
    main.appendChild(el('div', { className: 'plans-hero' }, [
      el('div', { className: 'plans-hero-row' }, [
        el('h2', { className: 'plans-hero-title', textContent: 'Calendar' }),
        el('button', {
          type: 'button',
          className: 'back-btn neu-inset',
          style: 'color:#ff2e93',
          textContent: 'Today',
          onClick: () => { state.calDate = new Date(); state.selectedCalDay = todayKey; render(); },
        }),
      ]),
    ]));
    
    main.appendChild(el('div', { className: 'neu-card insights-card stack-sm' }, [
      el('div', { className: 'cal-month-row' }, [
        el('button', { type: 'button', className: 'icon-btn-sq neu-btn', 'aria-label': 'Previous month', onClick: () => { state.calDate = new Date(calYear, calMonth - 1, 1); render(); } }, [ICONS.chevLeft()]),
        el('div', { style: 'font-size:1rem;font-weight:900;color:#fff', textContent: `${monthLabel} ${calYear}` }),
        el('button', { type: 'button', className: 'icon-btn-sq neu-btn', 'aria-label': 'Next month', onClick: () => { state.calDate = new Date(calYear, calMonth + 1, 1); render(); } }, [ICONS.chevRight()]),
      ]),
      el('div', { className: 'stats-grid-3' }, [
        el('div', { className: 'neu-inset stat-tile' }, [el('div', { className: 'stat-val emerald tabular-nums', textContent: String(monthSessions) }), el('div', { className: 'stat-lbl', textContent: 'Sessions' })]),
        el('div', { className: 'neu-inset stat-tile' }, [el('div', { className: 'stat-val tabular-nums', textContent: monthVolume >= 1000 ? `${(monthVolume / 1000).toFixed(1)}t` : String(Math.round(monthVolume)) }), el('div', { className: 'stat-lbl', textContent: 'Volume' })]),
        el('div', { className: 'neu-inset stat-tile' }, [el('div', { className: 'stat-val tabular-nums', style: 'color:#ff2e93', textContent: String(monthSets) }), el('div', { className: 'stat-lbl', textContent: 'Sets' })]),
      ]),
    ]));
    
    const calGrid = el('div', { className: 'cal-grid-7' });
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((d) => calGrid.appendChild(el('span', { className: 'cal-dow', textContent: d })));
    for (let i = 0; i < firstWeekday; i++) calGrid.appendChild(el('div', { style: 'height:2.75rem' }));
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const key = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const logs = state.store.completedWorkoutLogs[key] || [];
      const hasWorkout = logs.length > 0;
      const isSelected = activeDateKey === key;
      const isToday = key === todayKey;
    
      const btnChildren = [el('span', { className: 'week-day-num tabular-nums', textContent: String(dayNum) })];
      if (hasWorkout) {
        const dots = [];
        for (let di = 0; di < Math.min(3, logs.length); di++) dots.push(el('span', { className: 'cal-dot' }));
        btnChildren.push(el('div', { className: 'cal-dots' }, dots));
      }
    
      calGrid.appendChild(el('button', {
        type: 'button',
        className: `cal-day-btn${hasWorkout ? ' has-workout' : isToday ? ' today' : ' neu-btn'}${isSelected ? ' selected' : ''}`,
        onClick: () => { state.selectedCalDay = key; render(); },
      }, btnChildren));
    }
    main.appendChild(el('div', { className: 'neu-card insights-card stack-xs' }, [calGrid]));
    
    const logList = activeDayLogs.length > 0
      ? el('div', { className: 'stack-xs' }, activeDayLogs.map((log) => {
          const isOpen = String(state.expandedLogId) === String(log.id);
          const cardChildren = [
            el('button', {
              type: 'button',
              className: 'log-toggle-btn',
              onClick: () => {
                state.expandedLogId = isOpen ? null : log.id;
                render();
              },
            }, [
              el('div', { style: 'min-width:0;text-align:left;flex:1' }, [
                el('div', { style: 'font-size:0.875rem;font-weight:800;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', textContent: log.dayTitle }),
                el('div', { className: 'ex-reps', style: 'font-size:0.75rem', textContent: `${log.setsCompleted} sets · ${Math.round(log.sessionVolumeKg || 0).toLocaleString()} kg` }),
              ]),
              el('div', { style: 'display:flex;align-items:center;gap:0.5rem;flex-shrink:0' }, [
                el('span', { className: 'font-mono', style: 'font-size:0.75rem;font-weight:700;color:#34d399', textContent: formatDuration(log.durationSec) }),
                el('span', { style: `color:#6b7280;display:inline-flex;transform:rotate(${isOpen ? '90deg' : '0deg'});transition:transform 0.15s ease` }, [ICONS.chevRight()]),
              ]),
            ]),
          ];

          if (isOpen) {
            const detailChildren = [];
            if (Array.isArray(log.exercises) && log.exercises.length > 0) {
              const calUnit = getWeightUnit(state.store);
              log.exercises.forEach((ex) => {
                const setsText = (ex.sets || []).map((s) => `${s.weight}×${s.reps}${s.warmup ? ' (W)' : ''}`).join('  ·  ');
                const exVol = Math.round((ex.sets || []).filter((s) => !s?.warmup).reduce((sum, s) => sum + ((parseFloat(s.weight) || 0) * (parseInt(s.reps, 10) || 0)), 0));
                detailChildren.push(el('div', { className: 'log-ex-item' }, [
                  el('div', { className: 'top-bar-row' }, [
                    el('span', { className: 'log-ex-name', textContent: ex.name }),
                    exVol > 0 ? el('span', { className: 'log-ex-vol tabular-nums', textContent: `${exVol.toLocaleString()} ${calUnit}` }) : null,
                  ]),
                  el('div', { className: 'log-ex-sets tabular-nums', textContent: setsText || 'No sets recorded' }),
                ]));
              });
            } else {
              const fallbackTxt = log.sessionMaxWeight > 0
                ? `Summary log only · Top lift: ${log.sessionMaxWeightExercise || 'Lift'} (${log.sessionMaxWeight} kg)`
                : 'Summary log only — future workouts will record every set.';
              detailChildren.push(el('div', { className: 'log-ex-sets', textContent: fallbackTxt }));
            }

            detailChildren.push(el('button', {
              type: 'button',
              className: 'log-delete-btn neu-btn',
              onClick: () => {
                state.logToDelete = { dateKey: activeDateKey, log };
                render();
              },
            }, [ICONS.trash(), el('span', { textContent: 'Delete Log' })]));

            cardChildren.push(el('div', { className: 'log-details stack-xs' }, detailChildren));
          }

          return el('div', { className: `log-card neu-inset${isOpen ? ' open' : ''}` }, cardChildren);
        }))
      : el('div', { className: 'ex-reps', style: 'text-align:center;padding:1rem 0', textContent: 'Rest day — no workouts logged' });
    
    main.appendChild(el('div', { className: 'neu-card insights-card stack-sm' }, [
      el('div', { className: 'top-bar-row' }, [
        el('span', { style: 'font-size:0.875rem;font-weight:900;color:#ff2e93', textContent: formatUkDate(activeDateKey) }),
        el('span', { style: 'font-size:0.75rem;font-weight:700;color:#6b7280', textContent: `${activeDayLogs.length} logged` }),
      ]),
      logList,
    ]));
  }

  function renderAiView(main) {
    const cfg = state.store.aiConfig || {};
    const hasKey = !!(cfg.apiKey || '').trim();
    const isLive = hasKey && !state.isOffline;
    const providerLabel = cfg.provider === 'openai' ? 'OpenAI' : 'Gemini';
    
    main.appendChild(el('div', { className: 'plans-hero' }, [
      el('div', { className: 'plans-hero-row' }, [
        el('h2', { className: 'plans-hero-title', textContent: 'AI Coach' }),
        el('span', {
          className: `ai-badge neu-inset${isLive ? ' live' : ''}`,
          textContent: isLive ? `Live · ${providerLabel}` : 'Smart Offline',
        }),
      ]),
    ]));
    
    const seg = el('div', { className: 'ai-seg neu-inset' }, [
      el('button', {
        type: 'button',
        className: `ai-seg-btn${state.aiMode === 'generate' ? ' active' : ''}`,
        textContent: 'Describe',
        onClick: () => { state.aiMode = 'generate'; state.aiError = ''; state.aiCanFallback = false; render(); },
      }),
      el('button', {
        type: 'button',
        className: `ai-seg-btn${state.aiMode === 'import' ? ' active' : ''}`,
        textContent: 'Paste Routine',
        onClick: () => { state.aiMode = 'import'; state.aiError = ''; state.aiCanFallback = false; render(); },
      }),
    ]);
    
    const cardTop = [seg];
    
    if (state.aiMode === 'generate') {
      cardTop.push(el('div', { className: 'ai-head-row' }, [
        el('div', { className: 'ai-icon-box neu-inset' }, [ICONS.sparkles()]),
        el('div', { style: 'min-width:0' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Build a Workout Plan' }),
          el('p', { style: 'margin:0.125rem 0 0;font-size:0.8125rem;color:#9ca3af;line-height:1.4', textContent: 'Describe your goal, days, and equipment to draft a plan you can review and add to Workouts.' }),
        ]),
      ]));
    
      const promptTa = el('textarea', {
        rows: '3',
        className: 'ai-textarea neu-inset',
        placeholder: 'e.g. 4-day Upper / Lower hypertrophy split for gym, 45 min sessions...',
        disabled: state.aiGenerating,
        onInput: (e) => { state.aiPrompt = e.target.value; if (state.aiError) state.aiError = ''; },
      });
      promptTa.value = state.aiPrompt;
    
      const exampleButtons = AI_EXAMPLE_PROMPTS.map((p) => el('button', {
        type: 'button',
        className: 'ai-prompt neu-inset neu-btn',
        textContent: `“${p}”`,
        onClick: () => {
          state.aiPrompt = p;
          state.aiError = '';
          state.aiCanFallback = false;
          render();
        },
      }));
    
      const quickChips = ['Gym', 'Dumbbells', 'Bodyweight', 'Strength', 'Hypertrophy', '45 min'].map((chip) => el('button', {
        type: 'button',
        className: 'ai-chip neu-inset neu-btn',
        textContent: `+ ${chip}`,
        onClick: () => {
          const cur = state.aiPrompt.trim();
          state.aiPrompt = cur ? `${cur}, ${chip.toLowerCase()}` : chip;
          state.aiError = '';
          render();
        },
      }));
    
      cardTop.push(el('div', { className: 'stack-xs' }, [
        promptTa,
        el('div', { className: 'ai-chip-row' }, quickChips),
      ]));
    
      cardTop.push(el('div', { className: 'stack-xs' }, [
        el('div', { style: 'font-size:0.6875rem;font-weight:900;text-transform:uppercase;letter-spacing:0.05em;color:#9ca3af', textContent: 'Example Prompts' }),
        ...exampleButtons,
      ]));
    
      const bottomChildren = [];
      if (state.aiError) {
        const errBox = el('div', { className: 'ai-error neu-inset stack-xs' }, [
          el('div', { textContent: state.aiError }),
        ]);
        if (state.aiCanFallback) {
          errBox.appendChild(el('button', {
            type: 'button',
            className: 'ai-link-btn',
            textContent: 'Use Smart Offline Generator instead →',
            onClick: () => handleAiGenerate(true),
          }));
        }
        bottomChildren.push(errBox);
      }
    
      bottomChildren.push(el('div', { className: 'ai-hint-row' }, [
        el('span', {
          textContent: isLive
            ? `Using your ${providerLabel} API key on this device.`
            : state.isOffline && hasKey
              ? 'Offline — using Smart Offline Generator.'
              : 'Works offline. Add a Gemini or OpenAI key for live AI.',
        }),
        el('button', {
          type: 'button',
          className: 'ai-link-btn',
          textContent: hasKey ? 'AI Settings' : 'Add Key',
          onClick: () => { state.showSettingsModal = true; render(); },
        }),
      ]));
    
      const btnContent = state.aiGenerating
        ? [el('span', { className: 'spinner' }), el('span', { textContent: `Generating with ${providerLabel}...` })]
        : [ICONS.sparkles(), el('span', { textContent: isLive ? 'Generate with AI' : 'Generate Workout Plan' })];
    
      bottomChildren.push(el('button', {
        type: 'button',
        disabled: state.aiGenerating,
        className: 'ai-submit pink-grad',
        onClick: () => handleAiGenerate(false),
      }, btnContent));
    
      main.appendChild(el('div', { className: 'neu-card ai-card' }, [
        el('div', { className: 'stack-md' }, cardTop),
        el('div', { className: 'stack-sm' }, bottomChildren),
      ]));
    } else {
      cardTop.push(el('div', { className: 'ai-head-row' }, [
        el('div', { className: 'ai-icon-box neu-inset' }, [ICONS.duplicate()]),
        el('div', { style: 'min-width:0' }, [
          el('h3', { style: 'margin:0;font-size:1.125rem;font-weight:900;color:#fff', textContent: 'Import from Any AI' }),
          el('p', { style: 'margin:0.125rem 0 0;font-size:0.8125rem;color:#9ca3af;line-height:1.4', textContent: 'Paste a workout from ChatGPT, Claude, Gemini, or your notes (plain text or JSON).' }),
        ]),
      ]));
    
      const copyBtn = el('button', {
        type: 'button',
        className: `ai-copy-btn neu-inset neu-btn${state.aiCopied ? ' copied' : ''}`,
        onClick: async () => {
          let ok = false;
          try {
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(AI_COPY_PROMPT);
              ok = true;
            }
          } catch {}
          if (!ok) {
            try {
              const tmp = document.createElement('textarea');
              tmp.value = AI_COPY_PROMPT;
              tmp.style.position = 'fixed';
              tmp.style.opacity = '0';
              document.body.appendChild(tmp);
              tmp.select();
              ok = document.execCommand('copy');
              document.body.removeChild(tmp);
            } catch {}
          }
          if (ok) {
            state.aiCopied = true;
            showToast('Prompt copied — paste into ChatGPT or Claude');
            setTimeout(() => { state.aiCopied = false; render(); }, 2200);
          } else {
            state.aiError = 'Could not access clipboard on this device.';
            render();
          }
        },
      }, [state.aiCopied ? ICONS.check() : ICONS.copy(), el('span', { textContent: state.aiCopied ? 'Prompt Copied!' : 'Copy Format Prompt for ChatGPT / Claude' })]);
    
      const importTa = el('textarea', {
        rows: '7',
        className: 'ai-textarea mono neu-inset',
        placeholder: 'Day 1: Push\n- Bench Press 4x6-8 (rest 2m30s)\n- Incline DB Press 3x8-12\n- Lateral Raises 3x15\n\n...or paste JSON from AI',
        onInput: (e) => { state.aiImportText = e.target.value; if (state.aiError) state.aiError = ''; },
      });
      importTa.value = state.aiImportText;
    
      cardTop.push(copyBtn);
      cardTop.push(importTa);
    
      const bottomChildren = [];
      if (state.aiError) {
        bottomChildren.push(el('div', { className: 'ai-error neu-inset', textContent: state.aiError }));
      }
      bottomChildren.push(el('button', {
        type: 'button',
        className: 'ai-submit pink-grad',
        onClick: handleAiImport,
      }, [ICONS.plus(), el('span', { textContent: 'Review & Add to Workouts' })]));
    
      main.appendChild(el('div', { className: 'neu-card ai-card' }, [
        el('div', { className: 'stack-md' }, cardTop),
        el('div', { className: 'stack-sm' }, bottomChildren),
      ]));
    }
  }

  function renderBottomNav(rootEl) {
    const navItems = [
      { id: 'plans', label: 'Workouts', icon: ICONS.dumbbell },
      { id: 'insights', label: 'Insights', icon: ICONS.trendUp },
      { id: 'calendar', label: 'Calendar', icon: ICONS.calendar },
      { id: 'ai', label: 'AI', icon: ICONS.sparkles },
    ];
    rootEl.appendChild(el('nav', { className: 'bottom-nav' }, [
      el('div', { className: 'nav-grid' }, navItems.map(({ id, label, icon }) => {
        const isTabActive = id === 'plans'
          ? state.mainTab === 'plans' || state.mainTab === 'days' || state.mainTab === 'workout'
          : state.mainTab === id;
        const children = [icon()];
        if (id === 'plans' && state.activeWorkout) children.push(el('span', { className: 'nav-dot' }));
        return el('button', {
          type: 'button',
          'aria-label': label,
          title: label,
          className: `nav-btn${isTabActive ? ' active' : ' neu-btn'}`,
          onClick: () => setMainTab(id === 'plans' ? state.lastWorkoutView : id),
        }, children);
      })),
    ]));
  }

  Object.assign(Gainz, { renderHeader, renderPlansView, renderDaysView, renderWorkoutView, renderInsightsView, renderCalendarView, renderAiView, renderBottomNav });
})(window.Gainz = window.Gainz || {});