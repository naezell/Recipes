"""Build an Apple Shortcuts source file. Run on a Mac with --sign for a shareable copy."""
import argparse
import pathlib
import plistlib
import subprocess
import uuid

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--sign", action="store_true", help="Submit the shortcut to Apple's shortcuts sign utility on macOS")
parser.add_argument("--original-address", action="store_true", help="Use the address from the Christmas card")
args = parser.parse_args()
host = "recipe-box.vvgdg8b5dc.workers.dev" if args.original_address else "joyencore.com"
prefix = f"https://{host}/inbox#"
name = "Save to Abby’s Recipes"
actions = []


def action(identifier, **parameters):
    uid = str(uuid.uuid4()).upper()
    actions.append({"WFWorkflowActionIdentifier": "is.workflow.actions." + identifier,
                    "WFWorkflowActionParameters": {"UUID": uid, **parameters}})
    return {"Type": "ActionOutput", "OutputUUID": uid}


def token(value):
    return {"WFSerializationType": "WFTextTokenAttachment", "Value": value}


urls = action("detect.link", WFInput=token({"Type": "ExtensionInput"}))
first = action("getitemfromlist", WFInput=token(urls), WFItemSpecifier="First Item")
text = action("gettext", WFTextActionText={
    "WFSerializationType": "WFTextTokenString",
    "Value": {"string": prefix + "\ufffc", "attachmentsByRange": {"{%d, 1}" % len(prefix): first}}
})
action("openurl", WFInput=token(text))
workflow = {
    "WFWorkflowName": name, "WFWorkflowTypes": ["ActionExtension"],
    "WFWorkflowInputContentItemClasses": ["WFURLContentItem", "WFStringContentItem"],
    "WFWorkflowHasShortcutInputVariables": True,
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
    "WFWorkflowActions": actions,
}
source = pathlib.Path(name + ".unsigned.shortcut")
source.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
if args.sign:
    subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", str(source),
                    "--output", name + ".shortcut"], check=True)
else:
    print("Unsigned source only. Use --sign on macOS or follow the iPhone steps in Recipe Inbox.")
