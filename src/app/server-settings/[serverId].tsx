// Server settings, like Flackle's: overview (name, description, icon, banner, default
// notifications, system messages), links to roles, channels, invites, bans, audit log and lifts,
// and for the owner: hand the server over or delete it.

import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { ChoiceRow, Field, FormScreen, Row, Section } from "../../components/Form";
import { Sheet } from "../../components/Sheet";
import { Avatar, Button, Icon } from "../../components/ui";
import {
  cancelTransfer, deleteServer, errorText, loadServerInfo, removeServerImage, transferServer, updateServer, uploadServerImage, type ServerInfo,
} from "../../lib/admin";
import { can, loadPerms, PERM, usePerms } from "../../lib/extras";
import { usePeople } from "../../lib/members";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";
import { pickImage } from "../../lib/util/pickImage";

const NO_CHANNELS: never[] = [];
const NO_MEMBERS = {} as Record<string, never>;

export default function ServerSettings() {
  const t = useTheme();
  const router = useRouter();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const me = useChat((s) => s.me);
  const server = useChat((s) => s.servers.find((x) => x.id === serverId));
  const channels = useChat((s) => s.channels[serverId]) ?? NO_CHANNELS;
  const perms = usePerms((s) => s.bySrv[serverId]);
  const members = usePeople((s) => s.byServer[serverId]?.members) ?? NO_MEMBERS;
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyImage, setBusyImage] = useState<"icon" | "banner" | null>(null);
  const [picker, setPicker] = useState<"join" | "lift" | null>(null);
  const [danger, setDanger] = useState<"delete" | "transfer" | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [password, setPassword] = useState("");
  const [newOwner, setNewOwner] = useState<string | null>(null);
  const [ownerPicker, setOwnerPicker] = useState(false);

  useEffect(() => {
    void loadPerms(serverId);
    void useChat.getState().loadChannels(serverId);
    void usePeople.getState().loadMore(serverId);
    loadServerInfo(serverId)
      .then((i) => {
        setInfo(i);
        setName(i.name);
        setDesc(i.description ?? "");
      })
      .catch(() => toast("Couldn't load the server's settings."));
  }, [serverId]);

  const owner = !!info?.ownerId && info.ownerId === me?.id;
  const manage = owner || can(perms, PERM.MANAGE_SERVER);
  const textChannels = channels.filter((c) => c.kind === "text");
  const dirty = !!info && (name.trim() !== info.name || (desc.trim() || "") !== (info.description ?? ""));

  const save = async () => {
    if (!info || !name.trim()) return;
    setSaving(true);
    try {
      await updateServer(serverId, { name: name.trim(), description: desc.trim() || null });
      setInfo({ ...info, name: name.trim(), description: desc.trim() || undefined });
      toast("Saved");
    } catch (e) {
      toast(errorText(e, "Couldn't save."));
    } finally {
      setSaving(false);
    }
  };

  const setImage = async (which: "icon" | "banner") => {
    const f = await pickImage(which === "icon" ? [1, 1] : [16, 9]);
    if (!f || !info) return;
    setBusyImage(which);
    try {
      const url = await uploadServerImage(serverId, which, f);
      setInfo({ ...info, [which === "icon" ? "iconUrl" : "bannerUrl"]: url ?? f.uri });
    } catch (e) {
      toast(errorText(e, which === "icon" ? "Couldn't change the icon." : "Couldn't change the banner. Banners may need lifts."));
    } finally {
      setBusyImage(null);
    }
  };

  const clearImage = async (which: "icon" | "banner") => {
    if (!info) return;
    await removeServerImage(serverId, which).catch(() => toast("Couldn't remove it."));
    setInfo({ ...info, [which === "icon" ? "iconUrl" : "bannerUrl"]: undefined });
  };

  const setSystem = async (which: "join" | "lift", channelId: string | null) => {
    if (!info) return;
    const next = which === "join" ? { ...info, joinChannelId: channelId ?? undefined } : { ...info, liftChannelId: channelId ?? undefined };
    setInfo(next);
    await updateServer(serverId, which === "join" ? { joinChannelId: channelId } : { liftChannelId: channelId }).catch((e) => toast(errorText(e, "Couldn't save.")));
  };

  const doDanger = async () => {
    if (!info) return;
    try {
      if (danger === "delete") {
        await deleteServer(serverId, confirmName.trim(), password);
        toast(`Deleted ${info.name}`);
        router.dismissAll?.();
        router.replace("/(tabs)");
      } else if (danger === "transfer" && newOwner) {
        await transferServer(serverId, newOwner, confirmName.trim(), password);
        toast("Sent. They need to accept it on Flackle.");
        setDanger(null);
      }
    } catch (e) {
      toast(errorText(e, danger === "delete" ? "Couldn't delete the server. Check the name and your password." : "Couldn't hand it over. Check the name and your password."));
    }
  };

  if (!info) {
    return (
      <View style={{ flex: 1, backgroundColor: t.c.bg, alignItems: "center", justifyContent: "center" }}>
        <Stack.Screen options={{ title: server?.name ?? "Server settings" }} />
        <ActivityIndicator color={t.c.accent} />
      </View>
    );
  }

  const chanName = (id?: string) => (id ? `#${channels.find((c) => c.id === id)?.name ?? "channel"}` : "Off");
  const otherMembers = Object.values(members).filter((m) => m.user.id !== me?.id);

  return (
    <FormScreen>
      <Stack.Screen options={{ title: info.name }} />

      <Pressable onPress={manage ? () => setImage("banner") : undefined} onLongPress={manage && info.bannerUrl ? () => clearImage("banner") : undefined} accessibilityLabel="Server banner" style={{ marginHorizontal: t.s(14), marginTop: t.s(12), height: t.s(120), borderRadius: t.s(14), overflow: "hidden", backgroundColor: t.c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
        {info.bannerUrl ? <Image source={{ uri: info.bannerUrl }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" /> : null}
        {busyImage === "banner" ? <ActivityIndicator color="#fff" /> : !info.bannerUrl && manage ? <Text style={{ color: t.c.textMuted, fontWeight: "600" }}>Tap to add a banner</Text> : null}
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: t.s(12), marginTop: -t.s(34), marginHorizontal: t.s(28) }}>
        <Pressable onPress={manage ? () => setImage("icon") : undefined} onLongPress={manage && info.iconUrl ? () => clearImage("icon") : undefined} accessibilityLabel="Server icon" style={{ borderRadius: t.s(22), borderWidth: 4, borderColor: t.c.bg }}>
          <Avatar name={info.name} url={info.iconUrl} size={76} square />
          {manage ? (
            <View style={{ position: "absolute", right: -4, bottom: -4, width: t.s(26), height: t.s(26), borderRadius: t.s(13), backgroundColor: t.c.accent, alignItems: "center", justifyContent: "center" }}>
              {busyImage === "icon" ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="camera" size={14} color="#fff" />}
            </View>
          ) : null}
        </Pressable>
      </View>
      {manage ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12), marginHorizontal: t.s(20), marginTop: t.s(8) }}>Tap the icon or banner to change it, hold to remove it.</Text> : null}

      {manage ? (
        <Section title="Overview">
          <Field label="Server name" value={name} onChangeText={setName} maxLength={100} />
          <Field label="Description" value={desc} onChangeText={setDesc} multiline maxLength={1000} placeholder="What's this server about?" />
          {dirty ? (
            <View style={{ padding: t.s(12) }}>
              <Button title="Save changes" onPress={save} loading={saving} disabled={!name.trim()} />
            </View>
          ) : null}
          <ChoiceRow
            icon="notifications-outline"
            label="Default notifications"
            note="For people who haven't picked their own."
            value={info.defaultNotificationLevel}
            options={[["all", "All messages"], ["mentions", "Mentions"], ["nothing", "Nothing"]]}
            onChange={(v) => {
              setInfo({ ...info, defaultNotificationLevel: v });
              updateServer(serverId, { defaultNotificationLevel: v }).catch((e) => toast(errorText(e, "Couldn't save.")));
            }}
          />
          <Row icon="enter-outline" label="Welcome messages" note={`When someone joins: ${chanName(info.joinChannelId)}`} onPress={() => setPicker("join")} />
          <Row icon="rocket-outline" label="Lift messages" note={`When someone lifts the server: ${chanName(info.liftChannelId)}`} onPress={() => setPicker("lift")} />
        </Section>
      ) : null}

      <Section title="Manage">
        {can(perms, PERM.MANAGE_ROLES) || owner ? <Row icon="shield-half-outline" label="Roles" note="Names, colors and permissions" onPress={() => router.push({ pathname: "/server-roles/[serverId]", params: { serverId } })} /> : null}
        {can(perms, PERM.MANAGE_CHANNELS) || owner ? <Row icon="list-outline" label="Channels and categories" onPress={() => router.push({ pathname: "/server-channels/[serverId]", params: { serverId } })} /> : null}
        <Row icon="person-add-outline" label="Invites" note={can(perms, PERM.MANAGE_SERVER) || owner ? "Make, see and revoke invites, and your custom invite link" : "Make an invite"} onPress={() => router.push({ pathname: "/server-invites/[serverId]", params: { serverId } })} />
        {can(perms, PERM.BAN) || owner ? <Row icon="hammer-outline" label="Bans" onPress={() => router.push({ pathname: "/bans/[serverId]", params: { serverId } })} /> : null}
        {can(perms, PERM.VIEW_AUDIT_LOG) || owner ? <Row icon="document-text-outline" label="Audit log" note="Who changed what" onPress={() => router.push({ pathname: "/audit-log/[serverId]", params: { serverId } })} /> : null}
        {can(perms, PERM.MANAGE_EMOJI) || owner ? <Row icon="happy-outline" label="Emoji" note="The server's emoji packs" onPress={() => router.push({ pathname: "/server-emoji/[serverId]", params: { serverId } })} /> : null}
        <Row icon="rocket-outline" label="Lifts" note={manage ? "Level, lifter role and invite page" : "Lift this server"} onPress={() => (manage ? router.push({ pathname: "/server-lifts/[serverId]", params: { serverId } }) : router.push({ pathname: "/lifts", params: { server: serverId } }))} />
      </Section>

      {owner ? (
        <Section title="Owner" note="Handing the server over needs the new owner to accept it on Flackle. Deleting can't be undone.">
          <Row icon="swap-horizontal-outline" label="Transfer ownership" onPress={() => { setDanger(danger === "transfer" ? null : "transfer"); setConfirmName(""); setPassword(""); }} />
          {danger === "transfer" ? (
            <View>
              <Row icon="person-outline" label={newOwner ? (members[newOwner]?.user.displayName ?? "Member") : "Pick the new owner"} onPress={() => setOwnerPicker(true)} />
              <Field label={`Type "${info.name}" to confirm`} value={confirmName} onChangeText={setConfirmName} autoCapitalize="none" />
              <Field label="Your password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
              <View style={{ padding: t.s(12), gap: t.s(8) }}>
                <Button title="Send ownership request" kind="danger" disabled={!newOwner || confirmName.trim() !== info.name || !password} onPress={doDanger} />
                <Button title="Cancel a request I sent" kind="secondary" onPress={() => cancelTransfer(serverId).then(() => toast("Request cancelled")).catch(() => toast("There's no request to cancel."))} />
              </View>
            </View>
          ) : null}
          <Row icon="trash-outline" label="Delete server" danger onPress={() => { setDanger(danger === "delete" ? null : "delete"); setConfirmName(""); setPassword(""); }} />
          {danger === "delete" ? (
            <View>
              <Field label={`Type "${info.name}" to confirm`} value={confirmName} onChangeText={setConfirmName} autoCapitalize="none" />
              <Field label="Your password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
              <View style={{ padding: t.s(12) }}>
                <Button title={`Delete ${info.name} forever`} kind="danger" disabled={confirmName.trim() !== info.name || !password} onPress={doDanger} />
              </View>
            </View>
          ) : null}
        </Section>
      ) : null}

      <Sheet
        visible={!!picker}
        onClose={() => setPicker(null)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{picker === "join" ? "Welcome messages go to" : "Lift messages go to"}</Text>}
        actions={[
          { label: "Off", icon: "close-circle-outline", onPress: () => picker && setSystem(picker, null) },
          ...textChannels.map((c) => ({ label: `#${c.name}`, icon: "chatbox-outline" as const, onPress: () => picker && setSystem(picker, c.id) })),
        ]}
      />
      <Sheet
        visible={ownerPicker}
        onClose={() => setOwnerPicker(false)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>New owner</Text>}
        actions={
          otherMembers.length
            ? otherMembers.slice(0, 60).map((m) => ({ label: `${m.nickname ?? m.user.displayName} (@${m.user.username})`, icon: "person-outline" as const, onPress: () => setNewOwner(m.user.id) }))
            : [{ label: "Open the member list first so people load", icon: "people-outline" as const, onPress: () => {} }]
        }
      />
    </FormScreen>
  );
}
