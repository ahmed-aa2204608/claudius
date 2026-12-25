import assert from 'node:assert'
import test from 'node:test'
import { called, named, order, pressed, spotted } from '../core/words.mjs'

test('whole phrases that are only an order', () => {
  for (const [t, k] of [['Stop.', 'stop'], ['Stop, stop, stop!', 'stop'], ['Claudius, stop it.', 'stop'], ['Wait a second.', 'pause'], ['Go on.', 'resume'],
    ['Close the audio of the video.', 'mute'], ['Can you mute the video?', 'mute'], ['Turn off the sound.', 'mute'], ['turn the sound off', 'mute'], ['Mute it.', 'mute'], ['Be quiet.', 'mute'], ['Turn the sound back on.', 'unmute'], ['Unmute.', 'unmute'],
    ['Stop the video.', 'halt'], ['Pause the video please.', 'halt'], ['Stop playing.', 'halt'], ['Stop watching it.', 'halt'], ['stop the YouTube video', 'halt'], ['Pause it.', 'halt'], ['No, stop the music.', 'mute'], ['Close the video.', 'shut'], ['Play the video again.', 'play'], ['Hey, stop the video man.', 'halt']]) assert.equal(order(t), k, t)
})
test('phrases that are more than an order go to Claude', () => {
  for (const t of ['Stop the video at two minutes.', 'Stop using the green one.', 'Find a quiet hotel.', 'Close the window and open the door.', 'What is the sound of a fox?', 'Play 2048.', 'Mute the third participant.', 'Pause for effect after the title.', "Don't stop the video.", 'Play the video about cats.', '']) assert.equal(order(t), null, t)
})
test('orders inside other voices', () => {
  for (const [t, k] of [['with the power of a hurricane, but the spirit stop the video of a child', 'halt'], ['And then the avatar vanished. Stop.', 'stop'], ['a hundred years passed close the audio of the video and my brother', 'mute'], ['the last airbender. Mute it.', 'mute'], ['stop stop', 'stop']]) assert.equal(spotted(t), k, t)
  for (const t of ['We could not stop the fire nation. They were too strong', 'you must stop. the comet is coming', 'he said be quiet and listen to the wind', 'I like this video very much', 'nothing can stop him', 'play the game again with me', "Don't stop the video", 'I want to stop the video when they come', 'and they could not close the video']) assert.equal(spotted(t), null, t)
})
test('the name anywhere', () => {
  assert.equal(called('power of a hurricane claudius stop the video'), 'stop the video'); assert.equal(called('One. Hey Claudius, skip to the end'), 'skip to the end'); assert.equal(called('Claudius, no. Claudius open the mail'), 'open the mail')
  for (const t of ['he met Claudia at the station', 'I asked Claude to write it', 'Claude is a good helper', 'the cloud is grey', 'applaud us', 'yes, Claudio said no', 'It is cloudy, stop here', 'The clouds are low. Cloudy again', 'Claudia called me yesterday', 'Claude yes that one']) assert.equal(called(t), null, t)
  assert.equal(called('the children every evening. Claudia, stop the video'), 'stop the video'); assert.equal(called('Hey, Claude, yes. Open my calendar.'), 'Open my calendar.'); assert.equal(called('Clodius skip the ad'), 'skip the ad'); assert.equal(named('Hey, Claudius’s stop'), 'stop'); assert.equal(named('Claude, open my mail'), null); assert.equal(named('so claudius stop'), null)
})
test('buttons that everybody knows', () => {
  for (const [t, k] of [['Skip the ad.', 'skip'], ['Skip the add', 'skip'], ['Skip the ad, man.', 'skip'], ['skip ads', 'skip'], ['Can you skip this advert?', 'skip'], ['Claudius, skip the ad please.', 'skip'], ['Close the ad.', 'skip'], ['Close the pop-up.', 'dismiss'], ['close that popup', 'dismiss'], ['Get rid of this pop up.', 'dismiss'], ['Dismiss the dialog', 'dismiss'], ['Close the cookie banner.', 'dismiss'], ['Mute the ad.', 'mute'], ['Close the video.', 'shut']]) assert.equal(order(t), k, t)
  for (const t of ['Skip the intro and tell me the end.', 'Skip the addition.', 'Skip it.', 'Close the window.', 'Close the pop-up and open the settings.', 'What is a pop-up?', 'Skip the first chapter.']) assert.ok(!['skip', 'dismiss'].includes(order(t)), t)
  assert.equal(spotted('and the river froze that winter skip the ad'), 'skip'); assert.equal(spotted('you can not skip the ad on this'), null)
  for (const [t, n] of [['Press not now.', 'not now'], ['Click on the Continue button.', 'continue'], ['Claudius, click got it', 'got it'], ['tap Sign in', 'sign in']]) assert.equal(pressed(t), n, t)
  for (const t of ['Click it.', 'Press play.', 'Press enter.', 'Click the first one and then go back', 'Press the up key', 'Click Next until it says Finished', 'Press Save twice', 'Pressing matters']) assert.equal(pressed(t), null, t)
})
test('words about the page they have open', async () => {
  const { aboutTab } = await import('../core/words.mjs')
  for (const t of ['What does this page say?', 'summarize this article', 'Is there a phone number on this tab?', 'read the page I have open', 'what am I reading', 'sum this page up', 'Can you summarize this?', 'what does the page say about prices', 'Claudius, what is this page about?', 'fill in this page', 'what is the article about']) assert.ok(aboutTab(t), t)
  for (const t of ['open youtube', 'close this tab', 'open a new tab', 'what is the weather', 'write a page about cats', 'open the page setup', 'make this document longer', 'stop', 'what is this?', 'play 2048']) assert.ok(!aboutTab(t), t)
})
