import Constants from 'expo-constants';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronRight,
  FileText,
  Globe,
  HelpCircle,
  Info,
  LogOut,
  Moon,
  Shield,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/AuthProvider';
import { APP_LANGUAGES } from '@/i18n/translations';
import { useAuthStore } from '@/store/auth.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#000000';
const BLUE_LIGHT = '#F3F4F6';

export default function SettingsScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const params = useLocalSearchParams<{ name?: string }>();
  const studentName = params.name?.trim() || user?.name || 'Student';
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const { t, language, setLanguage } = useTranslation();
  const { isDark, colors, setDarkMode } = useAppTheme();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const { logout, deleteAccount } = useAuth();

  const handleLogout = () => {
    Alert.alert(t.logOut, t.logOutConfirmMsg, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.logOut,
        style: 'destructive',
        onPress: () => void logout(),
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(t.deleteAccountConfirmTitle, t.deleteAccountConfirmMsg, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.deleteAccountAction,
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAccount();
          } catch {
            Alert.alert(t.error, t.deleteAccountError);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom']}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.bg, borderBottomColor: colors.border },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          onPress={() => router.back()}>
          <ArrowLeft size={26} strokeWidth={2.2} color={colors.textSecondary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {t.settingsTitle}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.surfaceAlt }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Account & Preferences */}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            {t.sectionAccount}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.accountLabel}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() =>
              router.push({
                pathname: '/create-profile',
                params: { identifier: studentName, name: studentName, edit: 'true' },
              })
            }>
            <View style={styles.rowLeft}>
              <User size={20} color={colors.textSecondary} />
              <View>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  {t.accountLabel}
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>
                  {studentName}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.chooseLanguage}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => setLanguageModalVisible(true)}>
            <View style={styles.rowLeft}>
              <Globe size={20} color={colors.textSecondary} />
              <View>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  {t.chooseLanguage}
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>
                  {language}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Moon size={20} color={colors.textSecondary} />
              <View>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  {t.darkMode}
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>
                  {isDark ? t.on : t.off}
                </Text>
              </View>
            </View>
            <Switch
              value={isDark}
              onValueChange={(val) => void setDarkMode(val)}
              trackColor={{ false: '#D1D5DB', true: isDark ? '#525252' : '#000000' }}
              thumbColor={isDark ? '#FFFFFF' : '#F3F4F6'}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.notificationsLabel}
              style={styles.rowLeft}
              onPress={() =>
                router.push({
                  pathname: '/notifications',
                  params: { name: studentName },
                })
              }>
              <Bell size={20} color={colors.textSecondary} />
              <View>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  {t.notificationsLabel}
                </Text>
                <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>
                  {notificationsEnabled ? t.on : t.off}
                </Text>
              </View>
            </Pressable>
            <Switch
              value={notificationsEnabled}
              onValueChange={setNotificationsEnabled}
              trackColor={{ false: '#D1D5DB', true: isDark ? '#525252' : '#000000' }}
              thumbColor={notificationsEnabled ? colors.accent : '#F3F4F6'}
            />
          </View>
        </View>

        <View style={styles.sectionGap} />

        {/* Support & Legal */}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            {t.sectionSupportLegal}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.helpCentre}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => Alert.alert(t.helpCentre, t.helpCentreMsg)}>
            <View style={styles.rowLeft}>
              <HelpCircle size={20} color={colors.textSecondary} />
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                {t.helpCentre}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.privacyPolicy}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => Alert.alert(t.privacyPolicy, t.privacyPolicyMsg)}>
            <View style={styles.rowLeft}>
              <Shield size={20} color={colors.textSecondary} />
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                {t.privacyPolicy}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.termsConditions}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => Alert.alert(t.termsConditions, t.termsConditionsMsg)}>
            <View style={styles.rowLeft}>
              <FileText size={20} color={colors.textSecondary} />
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                {t.termsConditions}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Info size={20} color={colors.textSecondary} />
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                {t.appVersion}
              </Text>
            </View>
            <Text style={[styles.versionText, { color: colors.textMuted }]}>
              v{appVersion}
            </Text>
          </View>
        </View>

        <View style={styles.sectionGap} />

        {/* Session & Danger Zone */}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.logOut}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={handleLogout}>
            <View style={styles.rowLeft}>
              <LogOut size={20} color={colors.accent} />
              <Text style={[styles.logoutText, { color: colors.accent }]}>
                {t.logOut}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.deleteAccount}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={handleDeleteAccount}>
            <View style={styles.rowLeft}>
              <Trash2 size={20} color={colors.danger} />
              <Text style={[styles.deleteText, { color: colors.danger }]}>
                {t.deleteAccount}
              </Text>
            </View>
          </Pressable>
        </View>
      </ScrollView>

      {/* Choose Language Modal */}
      <Modal
        visible={languageModalVisible}
        animationType="slide"
        onRequestClose={() => setLanguageModalVisible(false)}>
        <SafeAreaView
          style={[styles.modalScreen, { backgroundColor: colors.bg }]}
          edges={['top', 'bottom']}>
          <View
            style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t.chooseLanguage}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close language picker"
              hitSlop={10}
              onPress={() => setLanguageModalVisible(false)}>
              <X size={22} color={colors.text} />
            </Pressable>
          </View>

          <FlatList
            data={APP_LANGUAGES}
            keyExtractor={(item) => item}
            renderItem={({ item }) => {
              const selected = item === language;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[
                    styles.langRow,
                    { borderBottomColor: colors.divider },
                    selected && { backgroundColor: colors.accentSoft },
                  ]}
                  onPress={() => {
                    void setLanguage(item);
                    setLanguageModalVisible(false);
                  }}>
                  <Text
                    style={[
                      styles.langText,
                      { color: colors.text },
                      selected && { color: colors.accent, fontWeight: '600' },
                    ]}>
                    {item}
                  </Text>
                  {selected ? <Check size={18} color={colors.accent} /> : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  headerSpacer: {
    width: 44,
  },
  scroll: {
    flex: 1,
    backgroundColor: '#F3F6F8',
  },
  scrollContent: {
    paddingBottom: 28,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
  },
  sectionLabel: {
    paddingTop: 14,
    paddingBottom: 6,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6B7280',
    letterSpacing: 0.6,
  },
  sectionGap: {
    height: 8,
    backgroundColor: '#F3F6F8',
  },
  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 12,
  },
  rowPressed: {
    opacity: 0.75,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#111827',
  },
  rowSubtitle: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 1,
  },
  versionText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6B7280',
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },
  logoutText: {
    fontSize: 15.5,
    fontWeight: '600',
    color: BLUE,
  },
  deleteText: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  modalScreen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  langRowSelected: {
    backgroundColor: BLUE_LIGHT,
  },
  langText: {
    fontSize: 15.5,
    color: '#1F2937',
  },
  langTextSelected: {
    color: BLUE,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.75,
  },
});
