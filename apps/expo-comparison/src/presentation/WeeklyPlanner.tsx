import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { Learner, ParentPortal, PlannerWeek, Session } from '../application/portal';
import { Action } from './components';
import { describeError } from './use-portal';
import { useTheme } from './theme';

export function WeeklyPlanner({ portal, session, learners }: { portal: ParentPortal; session: Session; learners: Learner[] }) {
  const [offset, setOffset] = useState(0);
  const [learner, setLearner] = useState<string>();
  const [reload, setReload] = useState(0);
  const [week, setWeek] = useState<PlannerWeek>();
  const [error, setError] = useState<string>();
  const { styles, accent } = useTheme();

  useEffect(() => {
    let cancelled = false;
    setWeek(undefined);
    setError(undefined);
    void portal.week(session, offset, learner).then((value) => {
      if (!cancelled) setWeek(value);
    }).catch((failure: unknown) => {
      if (!cancelled) setError(describeError(failure));
    });
    return () => { cancelled = true; };
  }, [portal, session, offset, learner, reload]);

  const range = portal.weekRange(offset);

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>Weekly Planner</Text>
    <Text style={styles.text}>{range.from} to {range.to}</Text>
    <View style={styles.row}>
      <Action label="Previous week" secondary onPress={() => setOffset((value) => value - 1)} />
      <Action label="This week" secondary onPress={() => setOffset(0)} />
      <Action label="Next week" secondary onPress={() => setOffset((value) => value + 1)} />
    </View>
    <View style={styles.row}>
      <Action label="All learners" secondary={learner !== undefined} selected={learner === undefined} onPress={() => setLearner(undefined)} />
      {learners.map(({ id, displayName }) =>
        <Action key={id} label={displayName} secondary={learner !== id} selected={learner === id} onPress={() => setLearner(id)} />)}
    </View>
    {error && <>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Action label="Retry" secondary onPress={() => setReload((value) => value + 1)} />
    </>}
    {!week && !error && <ActivityIndicator accessibilityLabel="Loading the week" color={accent} />}
    {week && <>
      <Text accessibilityRole="header" style={styles.heading}>Scheduled lessons</Text>
      {week.occurrences.length === 0 && <Text style={styles.description}>No lessons scheduled this week.</Text>}
      {week.occurrences.map((lesson) =>
        <View key={lesson.id} style={styles.card}>
          <Text style={styles.label}>{lesson.title}</Text>
          <Text style={styles.text}>{lesson.date}{lesson.time ? ' · ' + lesson.time : ''} · {lesson.subject} · {lesson.minutes} min</Text>
          {lesson.cancelled ? <Text style={styles.description}>Cancelled</Text> : lesson.participants.map(({ learnerId, state }) =>
            <Text key={learnerId} style={styles.description}>{learners.find(({ id }) => id === learnerId)?.displayName ?? 'Learner'} · {state.replace('_', ' ')}</Text>)}
        </View>)}
      <Text accessibilityRole="header" style={styles.heading}>Recorded learning</Text>
      {week.records.length === 0 && <Text style={styles.description}>No activities or observations this week.</Text>}
      {week.records.map((record) => <Text key={record.id} style={styles.text}>{record.date} · {record.title}</Text>)}
    </>}
  </View>;
}
