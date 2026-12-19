package com.efficiencyx.junos.inference

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class TripsTest {
    @Test
    fun everyTripToolIsDeclared() {
        val declared = ChatEngine.TOOL_SCHEMAS.map {
            Json.parseToJsonElement(it).jsonObject["function"]!!.jsonObject["name"]!!.jsonPrimitive.content
        }
        assertTrue(declared.containsAll(Trips.TOOLS.keys))
    }

    @Test
    fun guessesTypedInvites() {
        assertEquals("shop", Trips.guessInvite("Wanna go to Annalie's shop with me?", ""))
        assertEquals("cards", Trips.guessInvite("yeah sure", "Want to play some blackjack?"))
        assertEquals("date", Trips.guessInvite("wanna go on a date?", ""))
        assertEquals("", Trips.guessInvite("let's set a date for the move", ""))
        assertEquals("", Trips.guessInvite("not the shop today", ""))
        assertEquals("", Trips.guessInvite("What is your favorite color?", ""))
        assertEquals("arcade", Trips.guessInvite("wanna try the claw machine?", ""))
        assertEquals("ski", Trips.guessInvite("let's go skiing this weekend", ""))
        assertEquals("", Trips.guessInvite("let's skip it", ""))
        assertEquals("cook", Trips.guessInvite("wanna cook something together?", ""))
    }

    @Test
    fun readsHerYes() {
        assertTrue(Trips.replyAccepts("Fine.\nI'll go."))
        assertTrue(Trips.replyAccepts("I'm going. [A:smile]"))
        assertTrue(Trips.replyAccepts("Okay, lead the way."))
        assertFalse(Trips.replyAccepts("I don't want to go to Annalie's shop right now. I'm not ready to leave."))
        assertFalse(Trips.replyAccepts("I'm going to stay right here."))
    }

    @Test
    fun christmasMarketFromTheRegistry() {
        val repo = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .first { File(it, "webapp/holidays.json").isFile }
        Holidays.load(File(repo, "webapp/holidays.json").readText())
        assertEquals("", Holidays.outing("xmas"))
        assertEquals("", Holidays.outing("halloween"))
        assertEquals("holiday", Trips.guessInvite("wanna go to the christmas market?", ""))
        assertEquals("holiday", Trips.guessInvite("let's go ice skating", ""))
        assertEquals("Today is Christmas Day.", Holidays["xmas"]?.days?.get("12-25"))
    }
}
