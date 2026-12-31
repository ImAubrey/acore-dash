import { CONFIG_TARGETS } from '../config/configTargets';
import { ConfirmDialog } from './ConfirmDialog';
import { InfoDialog } from './InfoDialog';
import { ItemEditorDialog } from './ItemEditorDialog';

/** The dialogs that belong to the console as a whole rather than to one page. */
export function AppModals({ uiLanguage, sections, runtimeOutbounds, itemEditor, deleteConfirm, restartConfirm, info }) {
  const deleted = CONFIG_TARGETS[deleteConfirm.data?.target];
  return (
    <>
      <ItemEditorDialog
        editor={itemEditor}
        sections={sections}
        runtimeOutbounds={runtimeOutbounds}
        uiLanguage={uiLanguage}
      />
      <InfoDialog info={info} />
      <ConfirmDialog
        title={`Delete ${deleteConfirm.data?.label}?`}
        message={`This will remove the ${deleted?.longTitle || deleted?.title} from the config. Hot reload core to apply.`}
        confirmLabel="Delete"
        state={deleteConfirm}
      />
      <ConfirmDialog
        title="Restart core?"
        message="This will restart the Acore core. Pending routing and firewall edits will be uploaded first."
        confirmLabel="Restart core"
        state={restartConfirm}
      />
    </>
  );
}
