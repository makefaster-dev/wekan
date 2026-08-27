import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';

// The calendar engine is loaded ON DEMAND the first time a calendar template
// actually renders: it is one of the largest libraries in the client bundle
// and only the calendar board view needs it, so it must not ride on the
// first-load critical path. `calendarEngineReady` re-runs the render autorun
// below once the modules have arrived.
let calendarModules = null;
let calendarLoading = null;
const calendarEngineReady = new ReactiveVar(false);

function loadCalendarEngine() {
  if (!calendarLoading) {
    calendarLoading = Promise.all([
      import('@fullcalendar/core/main.cjs.js'),
      import('@fullcalendar/daygrid/main.cjs.js'),
      import('@fullcalendar/interaction/main.cjs.js'),
      import('@fullcalendar/list/main.cjs.js'),
      import('@fullcalendar/timegrid/main.cjs.js'),
      import('@fullcalendar/core/locales-all.js'),
    ]).then(([core, dayGrid, interaction, list, timeGrid, localesAll]) => {
      calendarModules = {
        Core: core,
        DayGrid: dayGrid,
        Interaction: interaction,
        List: list,
        TimeGrid: timeGrid,
        LocalesAll: localesAll,
      };
      calendarEngineReady.set(true);
    }).catch((e) => {
      // Allow a retry on the next render if the chunks failed to load.
      calendarLoading = null;
      // eslint-disable-next-line no-console
      console.error('[fullcalendar] loading the calendar engine failed:', e && e.message);
    });
  }
  return calendarLoading;
}

Template.fullcalendar.onRendered(function () {
  const instance = this;
  const container = this.find('div');

  this.autorunHandle = this.autorun(() => {
    // Reactive dependency: re-run once the lazily-imported engine arrives.
    calendarEngineReady.get();
    if (!calendarModules) {
      loadCalendarEngine();
      return;
    }
    const {
      Core: FullCalendarCore,
      DayGrid: FullCalendarDayGrid,
      Interaction: FullCalendarInteraction,
      List: FullCalendarList,
      TimeGrid: FullCalendarTimeGrid,
      LocalesAll: FullCalendarLocalesAll,
    } = calendarModules;
    const data = Template.currentData() || {};
    let preservedViewType = null;
    let preservedDate = null;

    if (!container) {
      return;
    }

    container.id = data.id || '';
    container.className = data.class || '';

    const options = { ...data };
    delete options.id;
    delete options.class;
    if (options.defaultView && !options.initialView) {
      options.initialView = options.defaultView;
    }
    delete options.defaultView;
    if (options.header && !options.headerToolbar) {
      options.headerToolbar = options.header;
    }
    delete options.header;

    if (!options.locales && FullCalendarLocalesAll && FullCalendarLocalesAll.default) {
      options.locales = FullCalendarLocalesAll.default;
    }

    if (instance.calendar) {
      // Keep the user's current view/date when reactive data updates.
      if (instance.calendar.view && instance.calendar.view.type) {
        preservedViewType = instance.calendar.view.type;
      }
      if (instance.calendar.getDate) {
        preservedDate = instance.calendar.getDate();
      }
      instance.calendar.destroy();
      instance.calendar = null;
    }

    if (preservedViewType && !options.initialView) {
      options.initialView = preservedViewType;
    }
    if (preservedDate && !options.initialDate) {
      options.initialDate = preservedDate;
    }

    instance.calendar = new FullCalendarCore.Calendar(container, {
      plugins: [
        FullCalendarDayGrid.default,
        FullCalendarInteraction.default,
        FullCalendarList.default,
        FullCalendarTimeGrid.default,
      ],
      ...options,
    });

    // Allow callers to manually access and refetch without jQuery plugin API.
    container._wekanCalendar = instance.calendar;
    instance.calendar.render();
  });
});

Template.fullcalendar.onDestroyed(function () {
  if (this.autorunHandle) {
    this.autorunHandle.stop();
    this.autorunHandle = null;
  }
  if (this.calendar) {
    this.calendar.destroy();
    this.calendar = null;
  }
});
