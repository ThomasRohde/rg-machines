;; All paths, including the output directory, are provided by build-rg-installer.ps1.
#define AppExe "RG Render.exe"
#define Media "ffmpeg-9.1-essentials_build"
#define MediaHash "835b9a733445ba7a56a37a26cf7bde84e2f3ce7da2a8ec984276bb2abb1b922c"
#define Tables "https://raw.githubusercontent.com/blender/blender/v5.2.5/release/datafiles/colormanagement/luts/"
#define AgX "AgX_Base_sRGB.cube"
#define AgXHash "e707a36f3e90ee79bc342332febf91334c02ce3974cac700ece00ca9d4507491"
#define BT "luminance_compensation_bt2020.cube"
#define BTHash "e3f5adcd8c08f77a96be141e8d504d58125cc80216a7a641abc970c85840cfd2"

[Setup]
AppId=RG.Machines.Render.Desktop
AppName=RG Render
AppVersion={#ReleaseVersion}
AppPublisher=RG Machines
AppPublisherURL=https://github.com/ThomasRohde/rg-machines
AppUpdatesURL=https://github.com/ThomasRohde/rg-machines/releases
VersionInfoCompany=RG Machines
VersionInfoDescription=RG Render for Windows
VersionInfoProductName=RG Render
VersionInfoVersion={#ReleaseVersion}.0
VersionInfoProductVersion={#ReleaseVersion}.0
VersionInfoTextVersion={#ReleaseVersion}
VersionInfoProductTextVersion={#ReleaseVersion}
OutputBaseFilename=RG-Render-{#ReleaseVersion}-Windows-x64-Setup
SetupIconFile={#Mark}
UninstallDisplayIcon={app}\{#AppExe}
DefaultDirName={localappdata}\Programs\RG Render
PrivilegesRequired=lowest
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
MinVersion=10.0
DisableDirPage=yes
DisableProgramGroupPage=yes
AllowNoIcons=yes
ChangesAssociations=yes
WizardStyle=modern dynamic
Compression=lzma2/fast
SolidCompression=yes
ArchiveExtraction=basic
RestartApplications=no
LicenseFile={#Terms}
InfoBeforeFile=README.txt

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts"

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "{tmp}\{#Media}\bin\ffmpeg.exe"; DestDir: "{app}\Runtime\bin"; ExternalSize: 110590976; Hash: "ed8f66cb877087a96f5bbb40a2944f0e764f2ad8870d5cb647360d912e62bc07"; Flags: external ignoreversion
Source: "{tmp}\{#Media}\bin\ffprobe.exe"; DestDir: "{app}\Runtime\bin"; ExternalSize: 110374912; Hash: "df0199f606faa88e9ad192732a7c3987acfb647663534c297772e17730611a08"; Flags: external ignoreversion
Source: "{tmp}\{#Media}\LICENSE"; DestDir: "{app}\Notices\FFmpeg"; ExternalSize: 35147; Flags: external ignoreversion
Source: "{tmp}\{#Media}\README.txt"; DestDir: "{app}\Notices\FFmpeg"; ExternalSize: 43002; Flags: external ignoreversion
Source: "{tmp}\{#AgX}"; DestDir: "{app}\Runtime\.tools\native\color\luts"; ExternalSize: 2716206; Hash: "{#AgXHash}"; Flags: external ignoreversion
Source: "{tmp}\{#BT}"; DestDir: "{app}\Runtime\.tools\native\color\luts"; ExternalSize: 1519956; Hash: "{#BTHash}"; Flags: external ignoreversion

[Icons]
Name: "{userprograms}\RG Render"; Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"
Name: "{userdesktop}\RG Render"; Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Classes\.rgfilm\OpenWithProgids"; ValueType: string; ValueName: "RGMachines.Film"; ValueData: ""; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\RGMachines.Film"; ValueType: string; ValueData: "RG Film"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\RGMachines.Film\DefaultIcon"; ValueType: string; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\RGMachines.Film\shell\open\command"; ValueType: string; ValueData: """{app}\{#AppExe}"" ""%1"""

[Run]
Filename: "{app}\{#AppExe}"; Description: "Launch RG Render"; Flags: postinstall nowait skipifsilent
Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"; Flags: nowait; Check: IsAppUpdate

[Code]
var
  MediaPage: TDownloadWizardPage;

function IsAppUpdate: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:RGUPDATE|0}') = '1');
end;

procedure InitializeWizard;
begin
  MediaPage := CreateDownloadPage('Preparing the local renderer',
    'Downloading and verifying FFmpeg and the display colour tables.', nil);
  MediaPage.ShowBaseNameInsteadOfUrl := True;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  OldVersion, NewVersion: Int64;
begin
  Result := True;
  if CurPageID <> wpReady then Exit;
  Result := False;
  if not StrToVersion('{#ReleaseVersion}.0', NewVersion) then Exit;
  if IsAppUpdate and not FileExists(ExpandConstant('{app}\{#AppExe}')) then begin
    SuppressibleMsgBox('RG Render is no longer installed. Run Setup normally to install it.',
      mbError, MB_OK, IDOK);
    Exit;
  end;
  if GetPackedVersion(ExpandConstant('{app}\{#AppExe}'), OldVersion) then
    if ComparePackedVersion(OldVersion, NewVersion) > 0 then begin
      SuppressibleMsgBox('A newer RG Render is already installed. Use that version or uninstall it first.',
        mbError, MB_OK, IDOK);
      Exit;
    end;
  MediaPage.Clear;
  MediaPage.Add('https://github.com/GyanD/codexffmpeg/releases/download/9.1/{#Media}.7z',
    '{#Media}.7z', '{#MediaHash}');
  MediaPage.Add('{#Tables}{#AgX}', '{#AgX}', '{#AgXHash}');
  MediaPage.Add('{#Tables}{#BT}', '{#BT}', '{#BTHash}');
  MediaPage.Show;
  try
    try
      MediaPage.Download;
      MediaPage.SetText('Unpacking the media tools', 'FFmpeg and FFprobe');
      ExtractArchive(ExpandConstant('{tmp}\{#Media}.7z'), ExpandConstant('{tmp}'), '', True, nil);
      Result := True;
    except
      if not MediaPage.AbortedByUser then
        SuppressibleMsgBox('Could not prepare the media tools. Check your internet connection and retry.' + #13#10 +
          GetExceptionMessage, mbCriticalError, MB_OK, IDOK);
    end;
  finally
    MediaPage.Hide;
  end;
end;
