import { Offline } from './Offline';
import { Reports } from './Reports';
import { Portfolio } from './Portfolio';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ParentPortal } from '../application/portal';
import { localAPI } from '../infrastructure/api';
import { secureSessionStore } from '../infrastructure/session-store';
import { Field, Action } from './components';
import { WeeklyPlanner } from './WeeklyPlanner';
import { usePortal } from './use-portal';
import { useTheme } from './theme';

const portal = new ParentPortal(localAPI, secureSessionStore);

export default function App() {
  return <SafeAreaProvider><PortalScreen /></SafeAreaProvider>;
}

function PortalScreen() {
  const { styles, accent } = useTheme();
  const { origin, session, learners, busy, message, pair, connect, signIn, refresh, add, signOut, changeServer } = usePortal(portal);
  const [address, setAddress] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [tab, setTab] = useState<'learners' | 'planner' | 'portfolio' | 'reports' | 'offline'>('learners');

  return <SafeAreaView style={styles.screen}>
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        <Text accessibilityRole="header" style={styles.title}>Skwelahan-Balay Expo</Text>
        {busy && <ActivityIndicator accessibilityLabel="Working" color={accent} />}
        {message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
        {!origin && <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Connect to the Mac</Text>
          <Action label="Scan Mac QR code" disabled={busy} onPress={()=>{void pair();}}/>
          <Text style={styles.description}>Run pnpm pair on your Mac. Scan only the code on your own Mac, or connect manually below.</Text>
          <Field label="HTTPS server address" value={address} onChangeText={setAddress} keyboardType="url"
            placeholder="https://server.local:8443" autoCapitalize="none" autoCorrect={false} editable={!busy} />
          <Action label="Connect" disabled={busy || !address.trim()} onPress={() => { void connect(address); }} />
          {message && <Action label="Open iOS Settings" secondary onPress={() => { void Linking.openSettings().catch(() => {}); }} />}
        </View>}
        {origin && !session && <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Parent access</Text>
          <Text style={styles.description}>Use an existing parent account from the same server.</Text>
          <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none"
            autoCorrect={false} textContentType="username" editable={!busy} />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" editable={!busy} />
          <Action label="Sign in" disabled={busy || !username.trim() || !password} onPress={() => {
            const value = password;
            setPassword('');
            void signIn(username, value);
          }} />
          <Action label="Change server" secondary disabled={busy} onPress={changeServer} />
        </View>}
        {session?.development && <Text accessibilityRole="header" style={styles.heading}>Development Mode • Shared sample data only</Text>}
        {session && <>
          <View style={styles.row}>
            <Action label="Learners" selected={tab === 'learners'} secondary={tab !== 'learners'} onPress={() => setTab('learners')} disabled={busy} />
            <Action label="Planner" selected={tab === 'planner'} secondary={tab !== 'planner'} onPress={() => setTab('planner')} disabled={busy} />
            <Action label="Portfolio" selected={tab === 'portfolio'} secondary={tab !== 'portfolio'} onPress={() => setTab('portfolio')} disabled={busy} />
            <Action label="Reports" selected={tab === 'reports'} secondary={tab !== 'reports'} onPress={() => setTab('reports')} disabled={busy} />
            <Action label="Offline" selected={tab === 'offline'} secondary={tab !== 'offline'} onPress={() => setTab('offline')} disabled={busy} />
            <Action label={session.development?"Leave demo":"Sign out"} secondary disabled={busy} onPress={() => { void signOut(); setTab('learners'); }} />
          </View>
          {tab === 'learners' ? <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.heading}>Learner profiles</Text>
            {learners.length === 0 && <Text style={styles.description}>No learners yet.</Text>}
            {learners.map((learner) => <Text key={learner.id} style={styles.text}>{learner.displayName}</Text>)}
            <Field label="Anonymous display name" value={name} onChangeText={setName} maxLength={80} editable={!busy} />
            <Action label="Add learner" disabled={busy || !name.trim()} onPress={() => {
              void add(name).then((saved) => { if (saved) setName(''); });
            }} />
            <Action label="Refresh learners" secondary disabled={busy} onPress={() => { void refresh(); }} />
          </View> : tab === 'offline' ? <Offline session={session} /> : tab === 'reports' ? <Reports session={session} learners={learners} /> : tab === 'portfolio' ? <Portfolio session={session} learners={learners} /> : <WeeklyPlanner portal={portal} session={session} learners={learners} />}
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
