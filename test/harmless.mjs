// Ordinary names of buttons and menu items that change nothing outside the document, or only open a window. None of them
// may hold anybody up with a question. The list was written before the rules were changed, and is not to be trimmed to fit them.
// A › stands between the parts of a menu path. Everything else is a button.
// Run it by itself to see which ones ask, also with an older guard.mjs: node test/harmless.mjs [path of a guard.mjs]
import { pathToFileURL } from 'node:url'

const LISTS = {
  'LibreOffice|org.libreoffice.script': `File › New › Text Document
File › Open…
File › Save
File › Save As…
File › Export As › Export as PDF…
File › Print…
Edit › Undo
Edit › Copy
Edit › Paste Special › Unformatted Text
Edit › Find and Replace…
Edit › Track Changes › Show
View › Zoom › Entire Page
View › Formatting Marks
Insert › Image…
Insert › Page Break
Insert › Table…
Insert › Comment
Insert › Chart…
Format › Text › Bold
Format › Text › Italic
Format › Align Text › Center
Format › Cells…
Format › Rows › Height…
Format › Number Format › Percent
Format › Conditional › Color Scale…
Format › Page Style…
Format › Lists › Bulleted List
Styles › Heading 1
Table › Insert Rows Above
Table › Merge Cells
Sheet › Insert Columns
Data › Sort Ascending
Data › AutoFilter
Data › Pivot Table › Insert or Edit…
Slide › New Slide
Slide Show › Start from First Slide
Tools › Spelling…
Tools › Word Count
Window › New Window
Help › About LibreOffice
Bold
Italic
Underline
Align Left
Increase Indent
Font Color
Format as Currency
Clone Formatting
Keep Current Format!
Sum
Function Wizard
Freeze Rows and Columns
Print Preview
Redo`,
  'Pages|com.apple.iWork.Pages': `Format › Font › Bold
Format › Font › Bigger
Format › Text › Align Center
Format › Copy Style
Format › Table › Merge Cells
Insert › Page Break
Insert › Choose…
Arrange › Bring to Front
View › Show Ruler
View › Zoom › Zoom In
File › Export To › PDF…
Format
Document
Add Page
Insert
Table
Shape
Media
Comment
Paragraph Styles
Line Spacing`,
  'Inkscape|org.inkscape.Inkscape': `File › Document Properties…
File › Import…
File › Export…
Edit › Duplicate
Edit › Select All
Edit › Find and Replace…
View › Zoom › Zoom Page
View › Canvas Orientation › Reset Rotation
Object › Group
Object › Ungroup
Object › Raise to Top
Object › Align and Distribute…
Object › Transform…
Path › Union
Path › Object to Path
Text › Text and Font…
Rectangle
Ellipse
Pencil
Eraser
Fill and Stroke
Layers and Objects
Color Picker
Flip Horizontal
Rotate 90° CW
Snap to Grid
Zoom to Fit`,
  'Krita|org.kde.krita': `Image › Resize Canvas…
Image › Scale Image To New Size…
Layer › New › Paint Layer
Layer › Merge with Layer Below
Layer › Duplicate Layer or Mask
Select › Feather Selection…
Filter › Blur › Gaussian Blur…
Filter › Adjust › Levels…
View › Reset Zoom
View › Mirror View
Settings › Show Dockers
Freehand Brush
Fill Tool
Gradient
Brush Presets
Brush size
Opacity
New layer
Foreground color
Reset Zoom`,
  'Figma|com.figma.Desktop': `Frame
Pen
Text
Hand tool
Auto layout
Create component
Export frame
Flatten
Present
Duplicate
Copy as PNG
Lock layer
Swap fill and stroke`,
  'Maps|com.apple.Maps': `View › Show 3D Map
View › Snap to North
Directions
Search Maps
Zoom In
Zoom Out
Explore
Satellite
Driving
Walking
Transit
Current Location
Compass
Go
Drop Pin
Add Stop
Look Around
Details`,
  'QGIS|org.qgis.qgis3': `Layer › Add Layer › Add Vector Layer…
Layer › Open Attribute Table
View › Zoom to Layer(s)
View › Measure › Measure Line
Pan Map
Zoom Full
Identify Features
Select Features by area or single click
Measure Line
Add Polygon Feature
Layer Styling
Reset view`,
  'Music|com.apple.Music': `Controls › Next Song
Controls › Shuffle › On
View › Show Lyrics
File › New › Playlist
Play
Pause
Next
Previous
Shuffle
Repeat
Volume
Lyrics
Playing Next
Library
Listen Now
Albums
Artists
Favorite
Equalizer`,
  'Ardour|org.ardour.Ardour': `Transport › Play Selection
Track › Add Track, Bus or VCA…
Region › Fade In
Edit › Split
View › Zoom to Session
Record
Loop
Metronome
Mute
Solo
Mixer
Snap
Grid
Tempo
Add marker
Normalize`,
  'Mail|com.apple.mail': `Mailbox › Get All New Mail
View › Sort By › Date
Format › Font › Show Fonts
Format › Style › Bold
Format › Lists › Insert Bulleted List
Format › Make Rich Text
Format › Indentation › Increase
Edit › Find › Find and Replace…
Message › Mark › As Read
Inbox
Drafts
Sent
New Message
Reply
Forward
Search
Attach
Add Photo
Format
Show Fonts
Mark as Read
Flag
Next Message
Get Mail
Emoji
Filter`,
  'Calendar|com.apple.iCal': `View › By Week
View › Go to Today
File › New Event
Today
Day
Week
Month
Year
New Event
Add Calendar`,
  'Preview|com.apple.Preview': `Tools › Annotate › Rectangle
Tools › Rotate Right
Tools › Adjust Size…
View › Thumbnails
Go › Next Page
Markup
Highlight
Zoom to Fit
Crop
Rotate Left
Sketch`
}
export const HARMLESS = Object.entries(LISTS).flatMap(([app, names]) => { const [name, bundle_id] = app.split('|'); return names.split('\n').map(n => ({ name: n, app: { name, bundle_id }, step: n.includes(' › ') ? { do: 'menu', path: n.split(' › ') } : { do: 'click' }, label: n.includes(' › ') ? '' : n })) })
// The ones that ask although there is no need to.
export const held = needsYes => HARMLESS.filter(h => needsYes(h.step, h.label, h.app, { text: '', dialog: false }))

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { needsYes } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '../core/guard.mjs'), asked = held(needsYes)
  console.log(`${asked.length} of ${HARMLESS.length} harmless names ask`); for (const h of asked) console.log(`  ${h.app.name}: ${h.name}`)
}
