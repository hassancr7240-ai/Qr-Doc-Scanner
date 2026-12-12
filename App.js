import { useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { WebView } from 'react-native-webview';
import { isOfficialLink } from './src/officialLink';

const COLORS = { bar: '#1F2A44', accent: '#F2A900', bg: '#F5F6F8', text: '#1F2A44', warn: '#B3261E' };

export default function App() {
  return (
    <SafeAreaProvider>
      <Scanner />
    </SafeAreaProvider>
  );
}

function Scanner() {
  const [permission, requestPermission] = useCameraPermissions();
  const [screen, setScreen] = useState('scan'); // 'scan' | 'result' | 'about'
  const [link, setLink] = useState(null);
  const [rejected, setRejected] = useState(null);
  const handling = useRef(false);

  function onScanned({ data }) {
    if (handling.current) return;
    handling.current = true;
    if (isOfficialLink(data)) {
      setRejected(null);
      setLink(data.trim());
      setScreen('result');
    } else {
      setRejected(data);
    }
  }

  function scanAgain() {
    handling.current = false;
    setRejected(null);
    setLink(null);
    setScreen('scan');
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>Document QR Scanner</Text>
        <View style={styles.menu}>
          <MenuItem label="Scan" active={screen !== 'about'} onPress={scanAgain} />
          <MenuItem label="About" active={screen === 'about'} onPress={() => setScreen('about')} />
        </View>
      </View>

      {screen === 'about' && (
        <View style={styles.body}>
          <Text style={styles.p}>
            Scan the QR code on a document. If it is an official link, the result page from
            econsulate.mfa.gov.af opens here. The details always come from the official site.
          </Text>
          <Text style={styles.p}>Codes that point anywhere else are flagged and not opened.</Text>
        </View>
      )}

      {screen === 'result' && link && (
        <View style={styles.flex}>
          <WebView
            source={{ uri: link }}
            style={styles.flex}
            // keep navigation on the official site only
            onShouldStartLoadWithRequest={(req) => isOfficialLink(req.url)}
          />
          <Pressable style={styles.button} onPress={scanAgain}>
            <Text style={styles.buttonText}>Scan another</Text>
          </Pressable>
        </View>
      )}

      {screen === 'scan' && (
        <View style={styles.flex}>
          {!permission ? null : !permission.granted ? (
            <View style={styles.body}>
              <Text style={styles.p}>Camera access is needed to scan QR codes.</Text>
              <Pressable style={styles.button} onPress={requestPermission}>
                <Text style={styles.buttonText}>Allow camera</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.flex}>
              <CameraView
                style={styles.flex}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={rejected ? undefined : onScanned}
              />
              {rejected ? (
                <View style={styles.banner}>
                  <Text style={styles.bannerText}>Not an official MFA link. It was not opened.</Text>
                  <Text style={styles.bannerSmall} numberOfLines={2}>{rejected}</Text>
                  <Pressable style={styles.button} onPress={scanAgain}>
                    <Text style={styles.buttonText}>Try again</Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.hint}>Point the camera at the QR code</Text>
              )}
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

function MenuItem({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.menuItem, active && styles.menuItemActive]}>
      <Text style={[styles.menuText, active && styles.menuTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bar },
  flex: { flex: 1, backgroundColor: COLORS.bg },
  header: { backgroundColor: COLORS.bar, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  title: { color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 10 },
  menu: { flexDirection: 'row', gap: 8 },
  menuItem: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 8 },
  menuItemActive: { backgroundColor: '#fff' },
  menuText: { color: '#fff', fontSize: 15 },
  menuTextActive: { color: COLORS.bar, fontWeight: '600' },
  body: { flex: 1, backgroundColor: COLORS.bg, padding: 20, gap: 12 },
  p: { color: COLORS.text, fontSize: 16, lineHeight: 23 },
  hint: { position: 'absolute', bottom: 24, alignSelf: 'center', color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
  banner: { position: 'absolute', left: 16, right: 16, bottom: 24, backgroundColor: '#fff', borderRadius: 12, padding: 16, borderLeftWidth: 4, borderLeftColor: COLORS.warn },
  bannerText: { color: COLORS.warn, fontWeight: '700', fontSize: 16 },
  bannerSmall: { color: '#555', marginTop: 4 },
  button: { backgroundColor: COLORS.accent, margin: 12, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: COLORS.bar, fontWeight: '700', fontSize: 16 },
});
