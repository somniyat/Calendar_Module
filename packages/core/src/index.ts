// @ts-nocheck
import './styles/base.css';
import './styles/timeline.css';
import './styles/resources.css';
import './styles/month.css';
import './styles/timegrid.css';

import CalendarCore from './core/calendarCore';

class Calendar extends CalendarCore {}

if (typeof window !== 'undefined') {
  window.OmniCalendar = Calendar;
}

export default Calendar;
